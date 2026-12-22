import React, { useState } from 'react';
import { useShop } from '../context/ShopContext';
import { PaymentMethod } from '../types';
import {
  Truck,
  Phone,
  Banknote,
  CheckCircle2,
  Lock,
  AlertCircle,
  Tag,
  QrCode,
} from 'lucide-react';
import { WhatsApp3DIcon } from '../components/icons/ThreeDIcons';
import { LazyImage } from '../components/LazyImage';
import { CouponQrScannerModal } from '../components/CouponQrScannerModal';
import { openExternalUrl } from '../utils/navigation';
import {
  calculateOrderGrandTotal,
  resolveCartItemImage,
  resolveCartItemUnitPrice,
  validateAndCalculatePromoDiscount,
  validateCartBeforeCheckout,
} from '../utils/checkoutHelpers';
import { formatUsdPrice } from '../utils/bundleHelpers';

export const CheckoutPage: React.FC = () => {
  const {
    lang,
    t,
    cart,
    products,
    cartSubtotal,
    promoCode,
    applyPromoCode,
    clearPromoCode,
    storeSettings,
    submitOrder,
    setCurrentView,
    generateWhatsAppOrderUrl,
  } = useShop();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [alternatePhone, setAlternatePhone] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState(
    storeSettings.deliveryZones[0]?.id || 'zone-chouf'
  );
  const [addressLine, setAddressLine] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [promoInput, setPromoInput] = useState(promoCode);
  const [promoFeedback, setPromoFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [isCouponScannerOpen, setIsCouponScannerOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedZone =
    storeSettings.deliveryZones.find((z) => z.id === selectedZoneId) ||
    storeSettings.deliveryZones[0];

  const deliveryFee = selectedZone ? selectedZone.fee : 0;
  const activePromo = promoCode
    ? validateAndCalculatePromoDiscount(promoCode, cartSubtotal, deliveryFee)
    : null;
  const appliedDiscount = activePromo && activePromo.isValid ? activePromo.discount : 0;
  const grandTotal = calculateOrderGrandTotal(cartSubtotal, appliedDiscount, deliveryFee);

  const handleApplyCheckoutPromo = () => {
    const result = applyPromoCode(promoInput, deliveryFee);
    if (result.isValid) {
      setPromoFeedback({
        type: 'success',
        msg: lang === 'ar' ? result.messageAr : result.messageEn,
      });
    } else {
      setPromoFeedback({
        type: 'error',
        msg: lang === 'ar' ? result.messageAr : result.messageEn,
      });
    }
  };

  const handleApplyScannedCheckoutCoupon = (code: string) => {
    const result = applyPromoCode(code, deliveryFee);
    if (result.isValid) {
      setPromoInput(result.normalizedCode);
      setPromoFeedback({
        type: 'success',
        msg: lang === 'ar' ? result.messageAr : result.messageEn,
      });
    }
    return result;
  };

  if (cart.length === 0) {
    return (
      <div className="py-24 bg-[#F5F8FC] dark:bg-[#0A0F1D] text-center min-h-[60vh] flex flex-col items-center justify-center">
        <h1 className="text-xl font-bold text-[#172033] dark:text-[#F8FAFC] mb-2">{t.emptyCart}</h1>
        <button
          onClick={() => setCurrentView('products')}
          className="px-6 py-2.5 rounded-xl bg-[#007AFF] text-white font-bold text-xs hover:bg-[#0066D6] cursor-pointer"
        >
          {t.continueShopping}
        </button>
      </div>
    );
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!fullName.trim()) {
      setErrorMessage(lang === 'ar' ? 'يرجى إدخال الاسم الكريم' : 'Please provide your full name');
      return;
    }

    if (!phone.trim() || phone.replace(/\D/g, '').length < 7) {
      setErrorMessage(
        lang === 'ar'
          ? 'يرجى إدخال رقم هاتف لبناني صالح (مثال: 70 773 067 أو 03 xxx xxx)'
          : 'Please provide a valid Lebanese phone number (e.g. 70 773 067)'
      );
      return;
    }

    if (!addressLine.trim()) {
      setErrorMessage(
        lang === 'ar'
          ? 'يرجى توضيح تفاصيل العنوان (الشارع، البناية، أو نقطة علامة)'
          : 'Please enter detailed address information'
      );
      return;
    }

    const cartValidation = validateCartBeforeCheckout(cart, products);
    if (!cartValidation.valid) {
      setErrorMessage(lang === 'ar' ? cartValidation.messageAr : cartValidation.messageEn);
      return;
    }

    try {
      setIsSubmitting(true);

      const orderItems = cart.map((item) => {
        const resolvedImg = resolveCartItemImage(item);
        return {
          productId: item.product.id,
          productName: item.product.name,
          brand: item.product.brand,
          price: resolveCartItemUnitPrice(item),
          quantity: item.quantity,
          image: resolvedImg,
          ...(item.selectedColor ? { color: item.selectedColor } : {}),
          ...(item.selectedColorImage ? { colorImage: item.selectedColorImage } : {}),
          ...(item.selectedVariant?.name ? { variantName: item.selectedVariant.name } : {}),
        };
      });

      const trimmedAlternate = alternatePhone.trim();
      const trimmedNotes = notes.trim();

      submitOrder({
        customer: {
          fullName: fullName.trim(),
          phone: phone.trim(),
          ...(trimmedAlternate ? { alternatePhone: trimmedAlternate } : {}),
          cityArea: lang === 'ar' ? selectedZone?.nameAr || '' : selectedZone?.nameEn || '',
          addressLine: addressLine.trim(),
          ...(trimmedNotes ? { notes: trimmedNotes } : {}),
        },
        items: orderItems,
        subtotal: cartSubtotal,
        discount: appliedDiscount,
        deliveryFee,
        total: grandTotal,
        currency: 'USD',
        status: 'new',
        paymentMethod,
        paymentStatus: paymentMethod === 'store_pickup' ? 'pending' : 'pay_on_delivery',
      });

      setCurrentView('order-confirmation');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to place order. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleWhatsAppInstantOrder = () => {
    if (!fullName.trim() || !phone.trim()) {
      setErrorMessage(lang === 'ar' ? 'يرجى ملء الاسم ورقم الهاتف أولاً' : 'Please fill in Name and Phone first');
      return;
    }

    const previewOrder = {
      customer: {
        fullName,
        phone,
        cityArea: lang === 'ar' ? selectedZone?.nameAr || '' : selectedZone?.nameEn || '',
        addressLine: addressLine || 'Delivery Across Lebanon',
      },
      items: cart,
      discount: appliedDiscount,
      total: grandTotal,
      paymentMethod,
    };

    const url = generateWhatsAppOrderUrl(previewOrder);
    openExternalUrl(url);
  };

  return (
    <div className="py-10 md:py-16 bg-[#FFFFFF] dark:bg-[#0A0F1D] text-[#172033] dark:text-[#F8FAFC] min-h-[100dvh] w-full transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EAF3FF] dark:bg-[#1E293B] border border-[#BAE6FD] dark:border-[#007AFF]/40 text-[#007AFF] dark:text-[#38BDF8] text-xs font-bold tracking-wider mb-2">
            <Lock className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'إتمام الطلب السريع والآمن' : 'FAST & SECURE CHECKOUT'}</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black text-[#172033] dark:text-[#F8FAFC]">{t.checkout}</h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-1">
            {lang === 'ar'
              ? 'متجر إلكتروني في الشوف — توصيل متاح لجميع المناطق اللبنانية مع خيار الدفع عند الاستلام.'
              : 'Online Store based in Chouf — Delivery available to all Lebanon with secure Cash on Delivery.'}
          </p>
        </div>

        {errorMessage && (
          <div className="mb-6 p-4 rounded-2xl bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-900 text-[#DC2626] dark:text-rose-400 text-xs flex items-center gap-2.5 font-medium">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-[#DC2626]" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleFormSubmit}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Customer & Delivery Information */}
            <div className="lg:col-span-7 space-y-6">
              {/* Customer Box */}
              <div className="p-6 rounded-3xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] shadow-xs space-y-4">
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2 pb-2 border-b border-[#DCE5F0] dark:border-[#1E293B]">
                  <Phone className="w-4 h-4 text-[#007AFF]" />
                  <span>{t.customerDetails}</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="text-xs text-[#172033] dark:text-[#F8FAFC] font-semibold block mb-1.5">
                      {t.fullName} <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Rami Al-Baba"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl px-3.5 py-2.5 text-xs text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-[#172033] dark:text-[#F8FAFC] font-semibold block mb-1.5">
                      {t.phoneNumber} <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="70 773 067 / 03 xxx xxx"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl px-3.5 py-2.5 text-xs text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 font-mono transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-[#172033] dark:text-[#F8FAFC] font-semibold block mb-1.5">
                      {t.alternatePhone}
                    </label>
                    <input
                      type="tel"
                      placeholder="07 72x xxx (Optional)"
                      value={alternatePhone}
                      onChange={(e) => setAlternatePhone(e.target.value)}
                      className="w-full bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl px-3.5 py-2.5 text-xs text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 font-mono transition-all"
                    />
                  </div>
                </div>
              </div>

              {/* Delivery Zone & Address */}
              <div className="p-6 rounded-3xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] shadow-xs space-y-4">
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2 pb-2 border-b border-[#DCE5F0] dark:border-[#1E293B]">
                  <Truck className="w-4 h-4 text-[#007AFF]" />
                  <span>{lang === 'ar' ? 'منطقة التوصيل ورسوم الشحن' : 'Delivery Area & Fees'}</span>
                </h3>

                <div>
                  <label className="text-xs text-[#172033] dark:text-[#F8FAFC] font-semibold block mb-1.5">
                    {t.deliveryArea} <span className="text-[#DC2626]">*</span>
                  </label>
                  <select
                    value={selectedZoneId}
                    onChange={(e) => setSelectedZoneId(e.target.value)}
                    className="w-full bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl px-3.5 py-2.5 text-xs text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] cursor-pointer"
                  >
                    {storeSettings.deliveryZones.map((zone) => (
                      <option key={zone.id} value={zone.id} className="dark:bg-[#111A2E]">
                        {lang === 'ar' ? zone.nameAr : zone.nameEn} —{' '}
                        {zone.fee === 0 ? (lang === 'ar' ? 'مجاني' : 'FREE') : `$${zone.fee} USD`} ({zone.estimatedDays})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-[#172033] dark:text-[#F8FAFC] font-semibold block mb-1.5">
                    {t.addressDetails} <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={lang === 'ar' ? 'مثال: الشوف، بيروت، المتن — الشارع، البناية، الطابق' : 'Area, Street name, Building, Floor, Landmark'}
                    value={addressLine}
                    onChange={(e) => setAddressLine(e.target.value)}
                    className="w-full bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl px-3.5 py-2.5 text-xs text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>

                <div>
                  <label className="text-xs text-[#172033] dark:text-[#F8FAFC] font-semibold block mb-1.5">
                    {t.orderNotes}
                  </label>
                  <textarea
                    rows={2}
                    placeholder={lang === 'ar' ? 'ملاحظات للسائق، وقت الاتصال المفضل...' : 'Delivery instructions, preferred delivery hours...'}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl px-3.5 py-2 text-xs text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
              </div>

              {/* Payment Methods */}
              <div className="p-6 rounded-3xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] shadow-xs space-y-4">
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2 pb-2 border-b border-[#DCE5F0] dark:border-[#1E293B]">
                  <Banknote className="w-4 h-4 text-[#007AFF]" />
                  <span>{t.paymentMethod}</span>
                </h3>

                <div className="space-y-3">
                  {/* COD */}
                  <label
                    className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      paymentMethod === 'cod'
                        ? 'bg-[#EAF3FF] dark:bg-[#1E293B] border-[#007AFF] text-[#172033] dark:text-[#F8FAFC]'
                        : 'bg-[#F5F8FC] dark:bg-[#111A2E] border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-[#F8FAFC] hover:border-[#007AFF]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment"
                      value="cod"
                      checked={paymentMethod === 'cod'}
                      onChange={() => setPaymentMethod('cod')}
                      className="mt-1 accent-[#007AFF]"
                    />
                    <div>
                      <span className="text-xs font-bold block">{t.cod}</span>
                      <span className="text-[11px] text-[#64748B] dark:text-slate-400 block mt-0.5">
                        {lang === 'ar'
                          ? 'ادفع نقداً عند استلام ومعاينة الطلب (بالدولار كاش أو بالليرة بسعر الصرف المعتمد).'
                          : 'Pay cash upon delivery after inspecting your items in USD or daily market rate.'}
                      </span>
                    </div>
                  </label>

                  {/* Chouf Courier Coordination */}
                  <label
                    className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      paymentMethod === 'store_pickup'
                        ? 'bg-[#EAF3FF] dark:bg-[#1E293B] border-[#007AFF] text-[#172033] dark:text-[#F8FAFC]'
                        : 'bg-[#F5F8FC] dark:bg-[#111A2E] border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-[#F8FAFC] hover:border-[#007AFF]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment"
                      value="store_pickup"
                      checked={paymentMethod === 'store_pickup'}
                      onChange={() => setPaymentMethod('store_pickup')}
                      className="mt-1 accent-[#007AFF]"
                    />
                    <div>
                      <span className="text-xs font-bold block">{t.storePickup}</span>
                      <span className="text-[11px] text-[#64748B] dark:text-slate-400 block mt-0.5">
                        {lang === 'ar'
                          ? `تنسيق توصيل مباشر وسريع داخل منطقة الشوف أو لأقرب نقطة استلام عبر ${storeSettings.storeNameAr || 'ON ALAA STORE'}.`
                          : `Direct fast dispatch across Chouf or arranged courier handoff via ${storeSettings.storeName || 'ON ALAA STORE'}.`}
                      </span>
                    </div>
                  </label>

                  {/* Whish Money */}
                  <label
                    className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      paymentMethod === 'whish_money'
                        ? 'bg-[#EAF3FF] dark:bg-[#1E293B] border-[#007AFF] text-[#172033] dark:text-[#F8FAFC]'
                        : 'bg-[#F5F8FC] dark:bg-[#111A2E] border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-[#F8FAFC] hover:border-[#007AFF]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment"
                      value="whish_money"
                      checked={paymentMethod === 'whish_money'}
                      onChange={() => setPaymentMethod('whish_money')}
                      className="mt-1 accent-[#007AFF]"
                    />
                    <div>
                      <span className="text-xs font-bold block">{t.whishTransfer}</span>
                      <span className="text-[11px] text-[#64748B] dark:text-slate-400 block mt-0.5">
                        {lang === 'ar'
                          ? `تحويل عبر تطبيق ويش موني إلى حساب ${storeSettings.storeNameAr || 'ON ALAA STORE'} وتأكيد الإشعار.`
                          : 'Transfer via Whish Money app to our verified store account before dispatch.'}
                      </span>
                    </div>
                  </label>

                </div>
              </div>
            </div>

            {/* Order Review Sidebar */}
            <div className="lg:col-span-5">
              <div className="p-6 rounded-3xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] sticky top-28 space-y-5 shadow-sm">
                <h3 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC] pb-3 border-b border-[#DCE5F0] dark:border-[#1E293B]">
                  {t.orderSummary} ({cart.length} {lang === 'ar' ? 'عناصر' : 'items'})
                </h3>

                {/* Items preview list */}
                <div className="max-h-60 overflow-y-auto space-y-3 divide-y divide-[#DCE5F0] dark:divide-[#1E293B] pr-1">
                  {cart.map((item, idx) => {
                    const price = resolveCartItemUnitPrice(item);
                    const capacityLabel =
                      item.selectedVariant?.name &&
                      item.selectedVariant.name.trim().toLowerCase() !==
                        (item.selectedColor || '').trim().toLowerCase()
                        ? item.selectedVariant.name
                        : undefined;
                    const lineTotal = Number((price * item.quantity).toFixed(2));
                    return (
                      <div key={idx} className="pt-2 first:pt-0 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <LazyImage
                            src={resolveCartItemImage(item)}
                            alt={item.product.name}
                            width={40}
                            height={40}
                            responsiveSizes="40px"
                            priority={idx < 3}
                            loading={idx < 3 ? 'eager' : 'lazy'}
                            wrapperClassName="w-10 h-10 rounded-lg overflow-hidden bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] flex-shrink-0"
                            className="w-full h-full object-cover"
                          />
                          <div className="truncate">
                            <span className="font-semibold text-[#172033] dark:text-[#F8FAFC] block truncate">
                              {lang === 'ar' ? item.product.nameAr || item.product.name : item.product.name}
                            </span>
                            <span className="text-[10px] text-[#64748B] dark:text-slate-400 tabular-nums">
                              x{item.quantity}
                              {item.selectedColor ? ` • ${item.selectedColor}` : ''}
                              {capacityLabel ? ` • ${capacityLabel}` : ''}
                              {item.bundleDiscountPct && item.bundleDiscountPct > 0
                                ? lang === 'ar'
                                  ? ` • باقة خصم ${item.bundleDiscountPct}%`
                                  : ` • Bundle ${item.bundleDiscountPct}% off`
                                : ''}
                            </span>
                          </div>
                        </div>
                        <span className="font-black text-[#007AFF] dark:text-[#38BDF8] flex-shrink-0 tabular-nums">
                          {formatUsdPrice(lineTotal)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Promo Code Input */}
                <div className="pt-3 border-t border-[#DCE5F0] dark:border-[#1E293B] space-y-2">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3" />
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value)}
                        placeholder={lang === 'ar' ? 'كود الخصم (مثال: ONALAA10)' : 'Promo code (e.g. ONALAA10)'}
                        data-testid="checkout-promo-input"
                        className="w-full bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl pl-8 pr-3 rtl:pl-3 rtl:pr-8 py-2 text-xs text-[#172033] dark:text-[#F8FAFC] uppercase tracking-wider focus:outline-none focus:border-[#007AFF]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyCheckoutPromo}
                      data-testid="checkout-apply-promo-btn"
                      className="px-3.5 py-2 rounded-xl bg-[#F5F8FC] dark:bg-[#111A2E] hover:bg-[#EAF3FF] dark:hover:bg-[#1E293B] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:text-[#007AFF] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {lang === 'ar' ? 'تطبيق' : 'Apply'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCouponScannerOpen(true)}
                      data-testid="checkout-scan-coupon-qr-btn"
                      aria-label={lang === 'ar' ? 'مسح كوبون الخصم بالكاميرا' : 'Scan coupon QR code'}
                      title={lang === 'ar' ? 'مسح كوبون QR' : 'Scan Coupon QR'}
                      className="px-2.5 py-2 rounded-xl bg-[#EAF3FF] dark:bg-[#172540] hover:bg-[#DCEBFF] dark:hover:bg-[#1E3A5F] border border-[#BAE6FD] dark:border-[#1E3A5F] hover:border-[#007AFF] text-[#007AFF] dark:text-[#38BDF8] text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
                    >
                      <QrCode className="w-4 h-4 shrink-0" />
                      <span className="hidden sm:inline">{lang === 'ar' ? 'QR' : 'Scan'}</span>
                    </button>
                    {promoCode && (
                      <button
                        type="button"
                        onClick={() => {
                          clearPromoCode();
                          setPromoInput('');
                          setPromoFeedback(null);
                        }}
                        className="px-3 py-2 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-bold text-[#DC2626] dark:text-rose-400 cursor-pointer"
                      >
                        {lang === 'ar' ? 'حذف' : 'Clear'}
                      </button>
                    )}
                  </div>
                  {promoFeedback && (
                    <p
                      className={`text-[11px] font-semibold ${
                        promoFeedback.type === 'success'
                          ? 'text-[#16A34A] dark:text-emerald-400'
                          : 'text-[#DC2626] dark:text-rose-400'
                      }`}
                    >
                      {promoFeedback.msg}
                    </p>
                  )}
                </div>

                {/* Totals */}
                <div className="space-y-2 pt-3 border-t border-[#DCE5F0] dark:border-[#1E293B] text-xs">
                  <div className="flex justify-between text-[#172033] dark:text-[#F8FAFC]">
                    <span>{t.subtotal}</span>
                    <span className="font-bold tabular-nums">{formatUsdPrice(cartSubtotal)} USD</span>
                  </div>

                  {appliedDiscount > 0 && (
                    <div
                      data-testid="checkout-discount-row"
                      className="flex justify-between text-[#16A34A] dark:text-emerald-400 font-bold"
                    >
                      <span>
                        {lang === 'ar' ? 'الخصم' : 'Promo Discount'}
                        {promoCode ? ` (${promoCode})` : ''}:
                      </span>
                      <span className="tabular-nums">-{formatUsdPrice(appliedDiscount)} USD</span>
                    </div>
                  )}

                  <div className="flex justify-between text-[#172033] dark:text-[#F8FAFC]">
                    <span>{t.deliveryFee} ({selectedZone ? (lang === 'ar' ? selectedZone.nameAr : selectedZone.nameEn) : ''})</span>
                    <span className="font-bold text-[#007AFF] dark:text-[#38BDF8] tabular-nums">
                      {deliveryFee === 0 ? (lang === 'ar' ? 'مجاني' : 'FREE') : `${formatUsdPrice(deliveryFee)} USD`}
                    </span>
                  </div>

                  <div className="pt-3 border-t border-[#DCE5F0] dark:border-[#1E293B] flex items-baseline justify-between">
                    <span className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">{t.total}</span>
                    <span
                      data-testid="checkout-grand-total"
                      className="text-2xl font-black text-[#007AFF] dark:text-[#38BDF8] tabular-nums"
                    >
                      {formatUsdPrice(grandTotal)} USD
                    </span>
                  </div>
                </div>

                {/* Order Submit CTA */}
                <div className="space-y-2.5 pt-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-4 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-sm shadow-md shadow-[#007AFF]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    <span>{isSubmitting ? (lang === 'ar' ? 'جاري التثبيت...' : 'Processing...') : t.placeOrder}</span>
                  </button>

                  {/* 1-Click WhatsApp Order Option */}
                  <button
                    type="button"
                    onClick={handleWhatsAppInstantOrder}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-50 via-green-50 to-emerald-100 hover:from-emerald-100 hover:to-green-100 dark:from-emerald-950/40 dark:via-emerald-900/40 dark:to-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-extrabold text-xs flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-sm hover:shadow-md hover:shadow-emerald-500/20 group active:scale-98"
                  >
                    <WhatsApp3DIcon size={22} />
                    <span>{lang === 'ar' ? 'استفسار / طلب عبر واتساب (70773067)' : 'Inquire / Order on WhatsApp (70773067)'}</span>
                  </button>
                </div>

                <div className="pt-2 text-[10px] text-[#64748B] dark:text-slate-400 text-center">
                  {lang === 'ar'
                    ? 'سيتواصل معكم فريق الشحن في الشوف لتأكيد موعد التوصيل إلى منطقتكم في لبنان.'
                    : 'Our Chouf dispatch team will call to confirm your Lebanon-wide delivery schedule.'}
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
      <CouponQrScannerModal
        isOpen={isCouponScannerOpen}
        onClose={() => setIsCouponScannerOpen(false)}
        lang={lang}
        onApplyCoupon={handleApplyScannedCheckoutCoupon}
      />
    </div>
  );
};
