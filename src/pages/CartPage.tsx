import React, { useEffect, useRef, useState } from 'react';
import { motion, useAnimationControls, useReducedMotion } from 'motion/react';
import { useShop } from '../context/ShopContext';
import { Trash2, ShoppingBag, ArrowRight, ShieldCheck, Tag, QrCode } from 'lucide-react';
import { WhatsApp3DIcon } from '../components/icons/ThreeDIcons';
import { LazyImage } from '../components/LazyImage';
import { CouponQrScannerModal } from '../components/CouponQrScannerModal';
import { openExternalUrl } from '../utils/navigation';
import { resolveCartItemImage, resolveCartItemUnitPrice } from '../utils/checkoutHelpers';
import { resolveCartDrawerScaleConfig } from '../utils/cartBadgeMotionHelpers';
import { formatUsdPrice } from '../utils/bundleHelpers';

export const CartPage: React.FC = () => {
  const {
    lang,
    t,
    cart,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    cartSubtotal,
    promoCode,
    cartDiscount,
    applyPromoCode,
    clearPromoCode,
    cartCount,
    setCurrentView,
    generateWhatsAppOrderUrl,
  } = useShop();

  const [couponInput, setCouponInput] = useState(promoCode);
  const [couponError, setCouponError] = useState('');
  const [couponSuccess, setCouponSuccess] = useState('');
  const [isCouponScannerOpen, setIsCouponScannerOpen] = useState(false);
  const [isCountBouncing, setIsCountBouncing] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const countBadgeControls = useAnimationControls();
  const prevCartCountRef = useRef<number | null>(null);
  const countBounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const prevCount = prevCartCountRef.current;
    prevCartCountRef.current = cartCount;

    if (prevCount === null || cartCount === prevCount || cartCount <= 0) {
      return;
    }

    const scaleConfig = resolveCartDrawerScaleConfig(prefersReducedMotion);
    if (!scaleConfig.enabled) {
      return;
    }

    setIsCountBouncing(true);
    if (countBounceTimerRef.current !== null) {
      window.clearTimeout(countBounceTimerRef.current);
    }

    countBadgeControls.stop();
    void countBadgeControls.start({
      scale: scaleConfig.scale,
      y: scaleConfig.y,
      transition: {
        duration: scaleConfig.duration,
        times: scaleConfig.times,
        ease: [0.22, 1, 0.36, 1],
      },
    });

    countBounceTimerRef.current = window.setTimeout(() => {
      setIsCountBouncing(false);
      countBounceTimerRef.current = null;
    }, scaleConfig.durationMs);
  }, [cartCount, prefersReducedMotion, countBadgeControls]);

  useEffect(() => {
    return () => {
      if (countBounceTimerRef.current !== null) {
        window.clearTimeout(countBounceTimerRef.current);
      }
    };
  }, []);

  const applyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError('');
    setCouponSuccess('');
    const result = applyPromoCode(couponInput);
    if (result.isValid) {
      setCouponSuccess(lang === 'ar' ? result.messageAr : result.messageEn);
    } else {
      setCouponError(lang === 'ar' ? result.messageAr : result.messageEn);
    }
  };

  const handleApplyScannedCoupon = (code: string) => {
    const result = applyPromoCode(code);
    if (result.isValid) {
      setCouponInput(result.normalizedCode);
      setCouponError('');
      setCouponSuccess(lang === 'ar' ? result.messageAr : result.messageEn);
    }
    return result;
  };

  const normalizedPromo = promoCode ? promoCode.trim().toUpperCase() : '';
  const isFreeShippingPromo = normalizedPromo === 'FREESHIP';
  const effectiveMerchDiscount = isFreeShippingPromo ? 0 : cartDiscount;
  const finalTotal = Math.max(0, cartSubtotal - effectiveMerchDiscount);

  if (cart.length === 0) {
    return (
      <div className="py-24 bg-[#F5F8FC] dark:bg-[#0A0F1D] min-h-[70vh] flex items-center justify-center">
        <div className="max-w-md mx-auto text-center p-8 bg-white dark:bg-[#0E1726] rounded-3xl border border-[#DCE5F0] dark:border-[#1E293B] shadow-sm space-y-4">
          <div className="w-20 h-20 rounded-full bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] flex items-center justify-center mx-auto text-[#64748B] dark:text-slate-400">
            <ShoppingBag className="w-10 h-10" />
          </div>
          <h1 className="text-xl font-bold text-[#172033] dark:text-[#F8FAFC]">{t.emptyCart}</h1>
          <p className="text-xs text-[#64748B] dark:text-slate-400">{t.emptyCartSub}</p>
          <button
            onClick={() => setCurrentView('products')}
            className="px-6 py-3 rounded-xl bg-[#007AFF] text-white font-bold text-xs hover:bg-[#0066D6] transition-colors cursor-pointer shadow-sm"
          >
            {t.continueShopping}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="py-12 md:py-20 bg-white dark:bg-[#0A0F1D] text-[#172033] dark:text-[#F8FAFC] min-h-[100dvh] w-full transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-8 pb-4 border-b border-[#DCE5F0] dark:border-[#1E293B]">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl sm:text-3xl font-black text-[#172033] dark:text-[#F8FAFC]">{t.cart}</h1>
              <motion.span
                data-testid="cart-page-count-badge"
                data-cart-page-bouncing={isCountBouncing ? 'true' : 'false'}
                animate={countBadgeControls}
                className={`inline-flex items-center justify-center min-w-[28px] h-7 px-2 rounded-full bg-[#007AFF] dark:bg-[#00BAF2] text-white dark:text-[#0B1117] text-sm font-extrabold tabular-nums leading-none will-change-transform transition-shadow duration-200 ${
                  isCountBouncing
                    ? 'shadow-[0_0_0_4px_rgba(0,122,255,0.28),0_4px_14px_rgba(0,122,255,0.45)] dark:shadow-[0_0_0_4px_rgba(0,186,242,0.32),0_4px_14px_rgba(0,186,242,0.55)]'
                    : 'shadow-xs'
                }`}
              >
                {cartCount}
              </motion.span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
              {lang === 'ar' ? 'قم بمراجعة الأجهزة وتعديل الكميات قبل التثبيت.' : 'Review selected tech and proceed to Lebanon checkout.'}
            </p>
          </div>
          <button
            onClick={clearCart}
            className="text-xs text-[#DC2626] hover:underline flex items-center gap-1 cursor-pointer font-semibold"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'تفريغ السلة' : 'Clear Cart'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Cart Table */}
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] rounded-3xl overflow-hidden shadow-xs">
              <div className="divide-y divide-[#DCE5F0] dark:divide-[#1E293B]">
                {cart.map((item, idx) => {
                  const itemPrice = resolveCartItemUnitPrice(item);
                  const maxStock = item.selectedVariant ? item.selectedVariant.stock : item.product.stock;
                  const capacityLabel =
                    item.selectedVariant?.name &&
                    item.selectedVariant.name.trim().toLowerCase() !==
                      (item.selectedColor || '').trim().toLowerCase()
                      ? item.selectedVariant.name
                      : undefined;
                  const lineTotal = Number((itemPrice * item.quantity).toFixed(2));

                  return (
                    <div key={idx} className="p-4 sm:p-6 flex flex-col sm:flex-row items-center gap-4 sm:gap-6 justify-between">
                      <div className="flex items-center gap-4 w-full sm:w-auto">
                        <LazyImage
                          src={resolveCartItemImage(item)}
                          alt={item.product.name}
                          width={80}
                          height={80}
                          responsiveSizes="80px"
                          priority={idx < 2}
                          loading={idx < 2 ? 'eager' : 'lazy'}
                          wrapperClassName="w-20 h-20 rounded-2xl overflow-hidden bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] flex-shrink-0"
                          className="w-full h-full object-cover"
                        />
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold text-[#007AFF] uppercase tracking-wider block">
                            {item.product.brand}
                          </span>
                          <h3 className="font-bold text-[#172033] dark:text-[#F8FAFC] text-sm line-clamp-1">
                            {lang === 'ar' ? item.product.nameAr || item.product.name : item.product.name}
                          </h3>
                          {(item.selectedColor || capacityLabel) && (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                              {item.selectedColor && (
                                <span>
                                  {lang === 'ar' ? 'اللون:' : 'Color:'} {item.selectedColor}
                                </span>
                              )}
                              {capacityLabel && (
                                <span className="font-medium text-[#172033] dark:text-slate-200">
                                  {capacityLabel}
                                </span>
                              )}
                            </div>
                          )}
                          <span className="text-xs font-semibold text-[#64748B] dark:text-slate-400 block mt-0.5 tabular-nums">
                            {formatUsdPrice(itemPrice)} USD
                            {item.bundleDiscountPct && item.bundleDiscountPct > 0 && (
                              <span className="ml-2 rtl:ml-0 rtl:mr-2 text-emerald-700 dark:text-emerald-400 font-semibold">
                                {lang === 'ar'
                                  ? `باقة · خصم ${item.bundleDiscountPct}%`
                                  : `Bundle · ${item.bundleDiscountPct}% off`}
                              </span>
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Quantity & Actions */}
                      <div className="flex items-center justify-between sm:justify-end gap-6 w-full sm:w-auto pt-3 sm:pt-0 border-t sm:border-t-0 border-[#DCE5F0] dark:border-[#1E293B]">
                        <div className="flex items-center bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              updateCartQuantity(
                                item.product.id,
                                item.quantity - 1,
                                item.selectedColor,
                                item.selectedVariant?.id,
                                item.bundleId
                              )
                            }
                            aria-label={`Decrease quantity for ${item.product.name}`}
                            className="px-3 py-1.5 text-xs text-[#172033] dark:text-[#F8FAFC] hover:bg-slate-200 dark:hover:bg-[#1E293B] transition-colors cursor-pointer"
                          >
                            -
                          </button>
                          <span className="px-3 py-1.5 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] min-w-[2rem] text-center">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={maxStock <= 0 || item.quantity >= maxStock}
                            onClick={() =>
                              updateCartQuantity(
                                item.product.id,
                                item.quantity + 1,
                                item.selectedColor,
                                item.selectedVariant?.id,
                                item.bundleId
                              )
                            }
                            aria-label={`Increase quantity for ${item.product.name}`}
                            className="px-3 py-1.5 text-xs text-[#172033] dark:text-[#F8FAFC] hover:bg-slate-200 dark:hover:bg-[#1E293B] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            +
                          </button>
                        </div>

                        <span className="text-base font-black text-[#007AFF] dark:text-[#38BDF8] min-w-[4rem] text-right rtl:text-left tabular-nums">
                          {formatUsdPrice(lineTotal)}
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            removeFromCart(
                              item.product.id,
                              item.selectedColor,
                              item.selectedVariant?.id,
                              item.bundleId
                            )
                          }
                          aria-label={`Remove ${item.product.name} from cart`}
                          className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#DC2626] dark:hover:text-rose-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Coupon Code Box */}
            <div className="p-5 rounded-2xl bg-[#F5F8FC] dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B]">
              <form onSubmit={applyCoupon} className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Tag className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3" />
                  <input
                    type="text"
                    placeholder={lang === 'ar' ? 'أدخل كود الخصم (مثال: ONALAA10 أو WELCOME10)' : 'Promo code (try ONALAA10)'}
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    data-testid="cart-promo-input"
                    className="w-full bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl pl-10 pr-3 rtl:pl-3 rtl:pr-10 py-2.5 text-xs text-[#172033] dark:text-[#F8FAFC] uppercase tracking-wider focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="cart-apply-promo-btn"
                  className="px-5 py-2.5 rounded-xl bg-white dark:bg-[#111A2E] hover:bg-[#EAF3FF] dark:hover:bg-[#1E293B] text-[#172033] dark:text-[#F8FAFC] hover:text-[#007AFF] dark:hover:text-[#38BDF8] font-bold text-xs border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {lang === 'ar' ? 'تطبيق الكود' : 'Apply Coupon'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsCouponScannerOpen(true)}
                  data-testid="cart-scan-coupon-qr-btn"
                  aria-label={lang === 'ar' ? 'مسح كوبون الخصم بالكاميرا' : 'Scan coupon QR code'}
                  className="px-4 py-2.5 rounded-xl bg-[#EAF3FF] dark:bg-[#172540] hover:bg-[#DCEBFF] dark:hover:bg-[#1E3A5F] text-[#007AFF] dark:text-[#38BDF8] font-bold text-xs border border-[#BAE6FD] dark:border-[#1E3A5F] hover:border-[#007AFF] transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span>{lang === 'ar' ? 'مسح QR' : 'Scan QR'}</span>
                </button>
                {promoCode && (
                  <button
                    type="button"
                    onClick={() => {
                      clearPromoCode();
                      setCouponInput('');
                      setCouponSuccess('');
                      setCouponError('');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#111A2E] hover:bg-red-50 dark:hover:bg-rose-950/40 text-[#DC2626] dark:text-rose-400 font-bold text-xs border border-[#DCE5F0] dark:border-[#1E293B] transition-colors cursor-pointer"
                  >
                    {lang === 'ar' ? 'إزالة' : 'Remove'}
                  </button>
                )}
              </form>
              {(couponSuccess || (promoCode && cartDiscount > 0)) && (
                <p className="text-xs text-[#16A34A] dark:text-emerald-400 font-semibold mt-2">
                  {couponSuccess || (lang === 'ar' ? `الكود ${promoCode} مطبّق` : `Promo ${promoCode} active`)}
                </p>
              )}
              {couponError && <p className="text-xs text-[#DC2626] dark:text-rose-400 font-semibold mt-2">{couponError}</p>}
            </div>
          </div>

          {/* Summary Sidebar */}
          <div className="lg:col-span-4">
            <div className="p-6 rounded-3xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] space-y-5 sticky top-28 shadow-sm">
              <h2 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC] pb-3 border-b border-[#DCE5F0] dark:border-[#1E293B]">
                {t.orderSummary}
              </h2>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-[#172033] dark:text-[#F8FAFC]">
                  <span>{t.subtotal}</span>
                  <span className="font-bold tabular-nums">{formatUsdPrice(cartSubtotal)} USD</span>
                </div>

                {effectiveMerchDiscount > 0 && (
                  <div className="flex justify-between text-[#16A34A] dark:text-emerald-400 font-bold">
                    <span>
                      {lang === 'ar' ? 'قيمة الخصم' : 'Discount Applied'}
                      {promoCode ? ` (${promoCode})` : ''}:
                    </span>
                    <span className="tabular-nums">-{formatUsdPrice(effectiveMerchDiscount)} USD</span>
                  </div>
                )}

                <div className="flex justify-between text-[#64748B] dark:text-slate-400">
                  <span>{t.deliveryFee}</span>
                  {isFreeShippingPromo ? (
                    <span className="text-[11px] font-bold text-[#16A34A] dark:text-emerald-400">
                      {lang === 'ar' ? 'مجاني عند التثبيت (FREESHIP)' : 'FREE at Checkout (FREESHIP)'}
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-[#007AFF] dark:text-[#38BDF8]">
                      {lang === 'ar' ? 'يُحسب عند اختيار المنطقة' : 'Calculated at Checkout'}
                    </span>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-[#DCE5F0] dark:border-[#1E293B] flex items-baseline justify-between">
                <span className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">{t.total}</span>
                <span className="text-2xl font-black text-[#007AFF] dark:text-[#38BDF8] tabular-nums">{formatUsdPrice(finalTotal)} USD</span>
              </div>

              {/* Checkout Buttons */}
              <div className="space-y-2.5 pt-2">
                <button
                  onClick={() => setCurrentView('checkout')}
                  className="w-full py-3.5 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-xs shadow-md shadow-[#007AFF]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{t.checkout}</span>
                  <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                </button>

                <button
                  onClick={() => {
                    const url = generateWhatsAppOrderUrl({ items: cart, discount: effectiveMerchDiscount, total: finalTotal });
                    openExternalUrl(url);
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-50 via-green-50 to-emerald-100 hover:from-emerald-100 hover:to-green-100 dark:from-emerald-950/40 dark:via-emerald-900/40 dark:to-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-extrabold text-xs flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-sm hover:shadow-md hover:shadow-emerald-500/20 group active:scale-98"
                >
                  <WhatsApp3DIcon size={22} />
                  <span>{lang === 'ar' ? 'استفسار / طلب عبر واتساب (70773067)' : 'Inquire / Order on WhatsApp (70773067)'}</span>
                </button>
              </div>

              <div className="pt-2 border-t border-[#DCE5F0] dark:border-[#1E293B] flex items-center gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
                <ShieldCheck className="w-4 h-4 text-[#16A34A] flex-shrink-0" />
                <span>{lang === 'ar' ? 'توصيل لجميع مناطق لبنان مع الدفع عند الاستلام' : 'Cash on Delivery across all Lebanon'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <CouponQrScannerModal
        isOpen={isCouponScannerOpen}
        onClose={() => setIsCouponScannerOpen(false)}
        lang={lang}
        onApplyCoupon={handleApplyScannedCoupon}
      />
    </div>
  );
};
