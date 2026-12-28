import React, { useEffect, useRef, useState } from 'react';
import { motion, useAnimationControls, useReducedMotion } from 'motion/react';
import { useShop } from '../context/ShopContext';
import { X, Trash2, ShoppingBag, ArrowRight, ShieldCheck } from 'lucide-react';
import { WhatsApp3DIcon } from './icons/ThreeDIcons';
import { LazyImage } from './LazyImage';
import { openExternalUrl } from '../utils/navigation';
import { resolveCartItemImage, resolveCartItemUnitPrice } from '../utils/checkoutHelpers';
import { resolveCartDrawerScaleConfig } from '../utils/cartBadgeMotionHelpers';
import { formatUsdPrice } from '../utils/bundleHelpers';

export const CartDrawer: React.FC = () => {
  const {
    lang,
    t,
    cart,
    isCartOpen,
    setIsCartOpen,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    cartSubtotal,
    cartCount,
    setCurrentView,
    generateWhatsAppOrderUrl,
  } = useShop();

  const prefersReducedMotion = useReducedMotion();
  const badgeControls = useAnimationControls();
  const prevCountRef = useRef<number | null>(null);
  const scaleTimerRef = useRef<number | null>(null);
  const [isCountScaling, setIsCountScaling] = useState<boolean>(false);
  const [confirmClearCart, setConfirmClearCart] = useState<boolean>(false);

  useEffect(() => {
    if (!isCartOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsCartOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCartOpen, setIsCartOpen]);

  // Smoothly scale and bounce the drawer count badge whenever cart items are updated while open
  useEffect(() => {
    if (!isCartOpen) {
      prevCountRef.current = null;
      setIsCountScaling(false);
      setConfirmClearCart(false);
      if (scaleTimerRef.current !== null) {
        window.clearTimeout(scaleTimerRef.current);
        scaleTimerRef.current = null;
      }
      return;
    }

    const prevCount = prevCountRef.current;
    prevCountRef.current = cartCount;

    if (prevCount === null || cartCount === prevCount) {
      return;
    }

    const scaleConfig = resolveCartDrawerScaleConfig(prefersReducedMotion);
    if (!scaleConfig.enabled) {
      return;
    }

    setIsCountScaling(true);
    if (scaleTimerRef.current !== null) {
      window.clearTimeout(scaleTimerRef.current);
    }

    badgeControls.stop();
    void badgeControls.start({
      scale: scaleConfig.scale,
      y: scaleConfig.y,
      transition: {
        duration: scaleConfig.duration,
        times: scaleConfig.times,
        ease: [0.22, 1, 0.36, 1],
      },
    });

    scaleTimerRef.current = window.setTimeout(() => {
      setIsCountScaling(false);
      scaleTimerRef.current = null;
    }, scaleConfig.durationMs);
  }, [isCartOpen, cartCount, prefersReducedMotion, badgeControls]);

  useEffect(() => {
    return () => {
      if (scaleTimerRef.current !== null) {
        window.clearTimeout(scaleTimerRef.current);
      }
    };
  }, []);

  if (!isCartOpen) return null;

  const handleCheckout = () => {
    setIsCartOpen(false);
    setCurrentView('checkout');
  };

  const handleWhatsAppQuickOrder = () => {
    const url = generateWhatsAppOrderUrl({ items: cart, total: cartSubtotal });
    openExternalUrl(url);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden animate-in fade-in duration-200">
      {/* Backdrop */}
      <div
        onClick={() => setIsCartOpen(false)}
        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
      />

      <div className="fixed inset-y-0 right-0 rtl:right-auto rtl:left-0 max-w-full flex pl-0 sm:pl-10 rtl:pl-0 rtl:pr-0 sm:rtl:pr-10">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'ar' ? 'سلة المشتريات' : 'Shopping Cart'}
          className="w-screen max-w-md bg-white dark:bg-[#0E1726] border-l rtl:border-l-0 rtl:border-r border-[#DCE5F0] dark:border-[#1E293B] shadow-2xl flex flex-col justify-between"
        >
          {/* Header */}
          <div className="p-5 border-b border-[#DCE5F0] dark:border-[#1E293B] flex items-center justify-between bg-[#F5F8FC] dark:bg-[#111A2E]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#EAF3FF] dark:bg-[#1E293B] flex items-center justify-center text-[#007AFF] dark:text-[#38BDF8]">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC]">
                  {lang === 'ar' ? 'سلة المشتريات' : 'Shopping Cart'}
                </h2>
                <motion.span
                  data-testid="cart-drawer-count-badge"
                  data-cart-drawer-scaling={isCountScaling ? 'true' : 'false'}
                  aria-label={
                    lang === 'ar'
                      ? `${cartCount} منتجات في السلة`
                      : `${cartCount} ${cartCount === 1 ? 'item' : 'items'} in cart`
                  }
                  animate={badgeControls}
                  className={`inline-flex origin-center items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full text-xs font-extrabold tabular-nums leading-none will-change-transform transition-all duration-200 ${
                    cartCount > 0
                      ? 'bg-[#007AFF] dark:bg-[#00BAF2] text-white dark:text-[#0B1117]'
                      : 'bg-slate-200 dark:bg-[#1E293B] text-[#64748B] dark:text-slate-400'
                  } ${
                    isCountScaling
                      ? 'shadow-[0_0_0_4px_rgba(0,122,255,0.28),0_4px_14px_rgba(0,122,255,0.4)] dark:shadow-[0_0_0_4px_rgba(0,186,242,0.32),0_4px_14px_rgba(0,186,242,0.5)]'
                      : 'shadow-xs'
                  }`}
                >
                  {cartCount}
                </motion.span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {cart.length > 0 && (
                confirmClearCart ? (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="cart-drawer-confirm-clear"
                      onClick={() => {
                        clearCart();
                        setConfirmClearCart(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {lang === 'ar' ? 'تأكيد الإفراغ' : 'Clear all'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearCart(false)}
                      className="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-[#64748B] dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#1E293B] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="cart-drawer-clear-trigger"
                    onClick={() => setConfirmClearCart(true)}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#64748B] dark:text-slate-400 hover:text-[#DC2626] dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'ar' ? 'إفراغ السلة' : 'Clear'}
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="p-2 rounded-lg text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-white hover:bg-slate-200 dark:hover:bg-[#1E293B] transition-colors cursor-pointer"
                aria-label={lang === 'ar' ? 'إغلاق السلة' : 'Close cart'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-5 divide-y divide-[#DCE5F0] dark:divide-[#1E293B] space-y-4">
            {cart.length > 0 ? (
              cart.map((item, idx) => {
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
                  <div key={idx} className="pt-4 first:pt-0 flex gap-4 items-center">
                    <LazyImage
                      src={resolveCartItemImage(item)}
                      alt={item.product.name}
                      width={64}
                      height={64}
                      responsiveSizes="64px"
                      priority={idx < 4}
                      loading={idx < 4 ? 'eager' : 'lazy'}
                      wrapperClassName="w-16 h-16 rounded-xl overflow-hidden flex-shrink-0 bg-[#F5F8FC] dark:bg-[#0A0F1D] border border-[#DCE5F0] dark:border-[#1E293B]"
                      className="w-full h-full object-cover"
                    />

                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] line-clamp-1">
                        {lang === 'ar' ? item.product.nameAr || item.product.name : item.product.name}
                      </h4>
                      {(item.selectedColor || capacityLabel || (item.bundleDiscountPct && item.bundleDiscountPct > 0)) && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-semibold mt-0.5">
                          {item.selectedColor && (
                            <span className="text-[#007AFF] dark:text-[#38BDF8]">
                              {item.selectedColor}
                            </span>
                          )}
                          {capacityLabel && (
                            <span className="text-[#475569] dark:text-slate-300">
                              {capacityLabel}
                            </span>
                          )}
                          {item.bundleDiscountPct && item.bundleDiscountPct > 0 && (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              {lang === 'ar'
                                ? `باقة · خصم ${item.bundleDiscountPct}%`
                                : `Bundle · ${item.bundleDiscountPct}% off`}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex items-center justify-between mt-2">
                        <div className="flex items-baseline gap-1.5 tabular-nums">
                          <span className="text-sm font-black text-[#007AFF] dark:text-[#38BDF8]">
                            {formatUsdPrice(lineTotal)}
                          </span>
                          {item.bundleDiscountPct && item.bundleDiscountPct > 0 && (
                            <span className="text-[10px] text-[#64748B] dark:text-slate-400 line-through">
                              {formatUsdPrice(
                                resolveCartItemUnitPrice({ ...item, bundleDiscountPct: undefined }) *
                                  item.quantity
                              )}
                            </span>
                          )}
                        </div>

                        {/* Quantity controls */}
                        <div className="flex items-center bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-lg overflow-hidden">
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
                            aria-label={
                              lang === 'ar'
                                ? `تقليل كمية ${item.product.nameAr || item.product.name}`
                                : `Decrease quantity for ${item.product.name}`
                            }
                            className="min-w-[34px] min-h-[34px] flex items-center justify-center text-sm font-bold text-[#172033] dark:text-[#F8FAFC] hover:bg-slate-200 dark:hover:bg-[#1E293B] transition-colors cursor-pointer"
                          >
                            −
                          </button>
                          <span className="px-2 py-1 text-xs font-bold tabular-nums text-[#172033] dark:text-[#F8FAFC] min-w-[1.75rem] text-center">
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
                            aria-label={
                              lang === 'ar'
                                ? `زيادة كمية ${item.product.nameAr || item.product.name}`
                                : `Increase quantity for ${item.product.name}`
                            }
                            className="min-w-[34px] min-h-[34px] flex items-center justify-center text-sm font-bold text-[#172033] dark:text-[#F8FAFC] hover:bg-slate-200 dark:hover:bg-[#1E293B] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      {maxStock > 0 && item.quantity >= maxStock && (
                        <p className="mt-1 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                          {lang === 'ar'
                            ? `الحد الأقصى المتوفر: ${maxStock}`
                            : `Max available stock: ${maxStock}`}
                        </p>
                      )}
                    </div>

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
                      aria-label={
                        lang === 'ar'
                          ? `إزالة ${item.product.nameAr || item.product.name} من السلة`
                          : `Remove ${item.product.name} from cart`
                      }
                      className="p-2 text-[#64748B] dark:text-slate-400 hover:text-[#DC2626] dark:hover:text-rose-400 transition-colors cursor-pointer"
                      title={lang === 'ar' ? 'إزالة' : 'Remove'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="py-20 text-center space-y-3">
                <div className="w-16 h-16 rounded-full bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] flex items-center justify-center mx-auto text-[#64748B] dark:text-slate-400">
                  <ShoppingBag className="w-8 h-8" />
                </div>
                <h3 className="font-bold text-[#172033] dark:text-[#F8FAFC] text-base">{t.emptyCart}</h3>
                <p className="text-xs text-[#64748B] dark:text-slate-400 max-w-xs mx-auto">{t.emptyCartSub}</p>
                <button
                  type="button"
                  onClick={() => {
                    setIsCartOpen(false);
                    setCurrentView('products');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#007AFF] text-white font-bold text-xs hover:bg-[#0066D6] transition-colors cursor-pointer"
                >
                  {t.continueShopping}
                </button>
              </div>
            )}
          </div>

          {/* Footer Checkout Summary */}
          {cart.length > 0 && (
            <div
              style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1.25rem)' }}
              className="p-5 border-t border-[#DCE5F0] dark:border-[#1E293B] bg-[#F5F8FC] dark:bg-[#111A2E] space-y-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#64748B] dark:text-slate-400 font-medium">{t.subtotal}</span>
                  <span className="text-xl font-black text-[#007AFF] dark:text-[#38BDF8] tabular-nums">
                    {formatUsdPrice(cartSubtotal)} USD
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 text-end">
                  {lang === 'ar'
                    ? 'كود خصم 10%: ONALAA10 · توصيل مجاني: FREESHIP'
                    : '10% off: ONALAA10 · Free shipping: FREESHIP'}
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleCheckout}
                  className="w-full py-3.5 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-[#007AFF]/25 transition-all cursor-pointer"
                >
                  <span>{t.checkout}</span>
                  <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsCartOpen(false);
                    setCurrentView('cart');
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white dark:bg-[#0E1726] hover:bg-[#F5F8FC] dark:hover:bg-[#1E293B] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-[#F8FAFC] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" />
                  <span>{lang === 'ar' ? 'عرض تفاصيل السلة والكوبونات' : 'View Full Cart & Apply Promo'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleWhatsAppQuickOrder}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-50 via-green-50 to-emerald-100 hover:from-emerald-100 hover:to-green-100 dark:from-emerald-950/40 dark:via-emerald-900/40 dark:to-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-extrabold text-xs flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-sm hover:shadow-md hover:shadow-emerald-500/20 group active:scale-98"
                >
                  <WhatsApp3DIcon size={20} />
                  <span>{lang === 'ar' ? 'استفسار / طلب عبر واتساب (70773067)' : 'Inquire / Order on WhatsApp (70773067)'}</span>
                </button>
              </div>

              <div className="flex items-center justify-center gap-1.5 text-[10px] text-[#64748B] dark:text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-[#007AFF]" />
                <span>{lang === 'ar' ? 'متجر إلكتروني بالشوف • التوصيل لجميع مناطق لبنان' : 'Online Store in Chouf • Delivery Available to All Lebanon'}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
