import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import { Product } from '../types';
import { useShop } from '../context/ShopContext';
import {
  Heart,
  Star,
  Scale,
  Share2,
  Eye,
  ShoppingCart,
  Truck,
  Check,
  Package,
  X,
  RotateCw,
  SlidersHorizontal,
  Box,
} from 'lucide-react';
import { LazyImage } from './LazyImage';
import { computeParallaxTiltOffsets } from '../utils/visualEffectsHelpers';
import {
  buildOfferBannerLabel,
  buildProductCardViewModel,
} from '../utils/productCardHelpers';
import { getWishlistButtonCopy } from '../utils/wishlistHelpers';
import { resolveDefaultCartSelection } from '../utils/checkoutHelpers';
import { NotifyMeControl } from './NotifyMeControl';
import { buildProductImageCandidates } from '../utils/localAssetRecovery';
import { shareProductWithWebShareApi } from '../utils/productShareHelpers';
import { isEligibleForSpinPreviewModal } from '../utils/spinPreviewModalHelpers';
import { getArRoomCopy, isEligibleForArRoomPreview } from '../utils/arRoomPreviewHelpers';


interface ProductCardProps {
  product: Product;
  layout?: 'grid' | 'column' | 'horizontal';
  showOfferDetails?: boolean;
  priority?: boolean;
  testId?: string;
  onRemove?: () => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  layout = 'grid',
  showOfferDetails = false,
  priority = false,
  testId = 'product-card',
  onRemove,
}) => {
  const {
    lang,
    categories,
    addToCart,
    setQuickViewProduct,
    setQuickSpecsProduct,
    setSpinPreviewProduct,
    setArPreviewProduct,
    toggleWishlist,
    isInWishlist,
    isInCompare,
    addToCompare,
    removeFromCompare,
    viewProductDetail,
    storeSettings,
  } = useShop();

  const isFavorited = isInWishlist(product.id);
  const isCompared = isInCompare(product.id);
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const [hasImageError, setHasImageError] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [shareStatus, setShareStatus] = useState<'idle' | 'sharing' | 'shared' | 'copied'>('idle');
  const [hoverSupported, setHoverSupported] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  });
  const [isTiltHovered, setIsTiltHovered] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const cardRef = useRef<HTMLElement>(null);
  const shareTimerRef = useRef<number | null>(null);
  const addedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setHoverSupported(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const canTilt = hoverSupported && !prefersReducedMotion;

  // Framer Motion spring-driven parallax depth tilt (zero re-renders per mouse move)
  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rawMediaX = useMotionValue(0);
  const rawMediaY = useMotionValue(0);
  const rawHover = useMotionValue(0);
  const rawGlareX = useMotionValue(50);
  const rawGlareY = useMotionValue(50);

  const tiltSpring = { stiffness: 260, damping: 24, mass: 0.6 };
  const rotateX = useSpring(rawRotateX, tiltSpring);
  const rotateY = useSpring(rawRotateY, tiltSpring);
  const mediaX = useSpring(rawMediaX, tiltSpring);
  const mediaY = useSpring(rawMediaY, tiltSpring);
  const hoverProgress = useSpring(rawHover, { stiffness: 300, damping: 26, mass: 0.55 });
  const glareX = useSpring(rawGlareX, { stiffness: 240, damping: 28 });
  const glareY = useSpring(rawGlareY, { stiffness: 240, damping: 28 });

  const cardY = useTransform(hoverProgress, [0, 1], [0, -4]);
  const cardScale = useTransform(hoverProgress, [0, 1], [1, 1.015]);
  const mediaScale = useTransform(hoverProgress, [0, 1], [1, 1.045]);
  const glareOpacity = useTransform(hoverProgress, [0, 1], [0, 0.22]);
  const glareBackground = useMotionTemplate`radial-gradient(240px circle at ${glareX}% ${glareY}%, rgba(255, 255, 255, 0.85), rgba(0, 186, 242, 0.16) 42%, transparent 72%)`;

  const handleCardPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!canTilt || e.pointerType !== 'mouse' || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const offsets = computeParallaxTiltOffsets({
      pointerX: e.clientX - rect.left,
      pointerY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      maxTiltDeg: 5.5,
      maxMediaShiftPx: 8,
      hoverSupported,
      reducedMotion: Boolean(prefersReducedMotion),
      isHovered: true,
    });
    rawRotateX.set(offsets.rotateX);
    rawRotateY.set(offsets.rotateY);
    rawMediaX.set(offsets.mediaOffsetX);
    rawMediaY.set(offsets.mediaOffsetY);
    rawGlareX.set(offsets.glareXPercent);
    rawGlareY.set(offsets.glareYPercent);
    rawHover.set(1);
    if (!isTiltHovered) setIsTiltHovered(true);
  };

  const resetCardTilt = () => {
    rawRotateX.set(0);
    rawRotateY.set(0);
    rawMediaX.set(0);
    rawMediaY.set(0);
    rawGlareX.set(50);
    rawGlareY.set(50);
    rawHover.set(0);
    if (isTiltHovered) setIsTiltHovered(false);
  };

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(shareTimerRef.current);
        shareTimerRef.current = null;
      }
      if (addedTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(addedTimerRef.current);
        addedTimerRef.current = null;
      }
    };
  }, []);

  const vm = buildProductCardViewModel(product, lang, storeSettings.whatsapp);
  const canLaunch360Spin = isEligibleForSpinPreviewModal(product, categories) && !vm.isOutOfStock;
  const canLaunchArPreview = isEligibleForArRoomPreview(product, categories);
  const arCopy = getArRoomCopy(lang);
  const offerBannerLabel = buildOfferBannerLabel(product, showOfferDetails, lang);
  const imageCandidates = buildProductImageCandidates(
    product,
    product.images?.[0],
    product.category
  );
  const primaryCardImage =
    buildProductImageCandidates(product, product.images?.[0], product.category, {
      includeCategoryFallback: false,
    })[0] || product.images?.[0];

  const handleOpenQuickModal = () => {
    setQuickViewProduct(product);
  };

  const handleAddToCart = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (vm.isOutOfStock) return;
    const defaults = resolveDefaultCartSelection(product);
    addToCart(
      product,
      1,
      defaults.selectedColor,
      defaults.selectedVariant,
      defaults.selectedColorImage,
      defaults.colorPriceAdjustment
    );
    setJustAdded(true);
    if (addedTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      setJustAdded(false);
      addedTimerRef.current = null;
    }, 1200);
  };

  const handleQuickView = (e: React.MouseEvent) => {
    e.stopPropagation();
    setQuickViewProduct(product);
  };

  const handleOpenQuickSpecs = (e: React.MouseEvent) => {
    e.stopPropagation();
    setQuickSpecsProduct(product);
  };

  const wishlistCopy = getWishlistButtonCopy(isFavorited, lang, vm.displayTitle);

  const handleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(product.id);
  };

  return (
    <motion.article
      ref={cardRef}
      data-testid={testId}
      data-product-id={product.id}
      data-parallax-tilt={canTilt ? 'active' : 'static'}
      data-tilt-hovered={isTiltHovered ? 'true' : 'false'}
      onPointerMove={handleCardPointerMove}
      onPointerLeave={resetCardTilt}
      onPointerCancel={resetCardTilt}
      style={
        canTilt
          ? {
              transformPerspective: 950,
              rotateX,
              rotateY,
              y: cardY,
              scale: cardScale,
              transformStyle: 'preserve-3d',
            }
          : undefined
      }
      whileTap={{ scale: 0.988, transition: { duration: 0.1 } }}
      onClick={handleOpenQuickModal}
      className={`group oaa-product-card ${canTilt ? 'hover:will-change-transform' : ''} ${
        layout === 'column' ? 'oaa-product-card--column' : ''
      }`}
    >
      {/* Top Visual Media + Full-Width Offer Banner Block */}
      <div className="oaa-card-media-wrap">
        <div className="oaa-card-media">
          {!hasImageError && (
            <div
              aria-hidden="true"
              className={`product-card-skeleton absolute inset-3 rounded-xl pointer-events-none transition-opacity duration-300 z-0 ${
                isImageLoaded ? 'opacity-0' : 'opacity-100'
              }`}
            />
          )}

          <motion.div
            style={
              canTilt
                ? {
                    x: mediaX,
                    y: mediaY,
                    scale: mediaScale,
                  }
                : undefined
            }
            className="w-full h-full flex items-center justify-center relative z-[1]"
          >
            {!hasImageError && primaryCardImage ? (
              <LazyImage
                src={primaryCardImage}
                fallbackCandidates={imageCandidates}
                alt={`${vm.displayTitle} - ${product.brand} authentic tech in Lebanon`}
                width={800}
                height={800}
                responsiveSizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                priority={priority}
                loading={priority ? 'eager' : 'lazy'}
                rootMargin="0px"
                onLoaded={() => setIsImageLoaded(true)}
                onError={() => {
                  setHasImageError(true);
                  setIsImageLoaded(true);
                }}
                wrapperClassName="w-full h-full flex items-center justify-center"
                className="oaa-card-img"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#64748B] dark:text-slate-400">
                <Package className="w-9 h-9 opacity-60" />
                <span className="text-[11px] font-bold uppercase tracking-wider truncate max-w-full px-2">
                  {vm.brandLabel}
                </span>
              </div>
            )}
          </motion.div>

          {canTilt && (
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[2] mix-blend-soft-light"
              style={{
                opacity: glareOpacity,
                background: glareBackground,
              }}
            />
          )}

          {vm.isOutOfStock && (
            <span className="oaa-stock-corner-pill">
              {lang === 'ar' ? 'نفذت الكمية' : 'Out of Stock'}
            </span>
          )}

          {canLaunch360Spin && (
            <button
              type="button"
              data-testid={`product-spin-preview-btn-${product.id}`}
              onClick={(e) => {
                e.stopPropagation();
                setSpinPreviewProduct(product);
              }}
              title={lang === 'ar' ? 'معاينة تفاعلية 360°' : '360° Interactive Spin Preview'}
              aria-label={
                lang === 'ar'
                  ? `معاينة تفاعلية 360 درجة لـ ${vm.displayTitle}`
                  : `360° Interactive Spin Preview for ${vm.displayTitle}`
              }
              className="absolute top-2.5 left-2.5 rtl:left-auto rtl:right-2.5 z-20 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#0F172A]/90 dark:bg-[#007AFF]/90 hover:bg-[#007AFF] dark:hover:bg-[#0284C7] text-white text-[10px] font-bold tracking-wide shadow-sm border border-white/15 transition-colors cursor-pointer"
            >
              <RotateCw className="w-3 h-3 shrink-0" />
              <span>360°</span>
            </button>
          )}

          {canLaunchArPreview && (
            <button
              type="button"
              data-testid={`product-ar-preview-btn-${product.id}`}
              onClick={(e) => {
                e.stopPropagation();
                setArPreviewProduct(product);
              }}
              title={arCopy.cardButtonTitle}
              aria-label={`${arCopy.cardButtonTitle} — ${vm.displayTitle}`}
              className="absolute bottom-2.5 left-2.5 rtl:left-auto rtl:right-2.5 z-20 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/95 dark:bg-[#0B1120]/92 hover:bg-[#007AFF] hover:text-white dark:hover:bg-[#007AFF] text-[#0F172A] dark:text-[#38BDF8] text-[10px] font-bold tracking-wide shadow-sm border border-[#CBD5E1]/90 dark:border-[#38BDF8]/35 transition-colors cursor-pointer"
            >
              <Box className="w-3 h-3 shrink-0" />
              <span>{arCopy.cardButtonLabel}</span>
            </button>
          )}

          {/* Top-Right 30x30 Utility Action Stack */}
          <div className="oaa-action-stack">
            {onRemove && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
                className="oaa-action-btn hover:text-rose-600"
                title={lang === 'ar' ? 'إزالة من القائمة' : 'Remove item'}
                aria-label={
                  lang === 'ar'
                    ? `إزالة ${vm.displayTitle} من المشاهدة مؤخراً`
                    : `Remove ${vm.displayTitle} from recently viewed`
                }
              >
                <X className="w-4 h-4" />
              </button>
            )}

            <div className="oaa-compare-wrap">
              <button
                type="button"
                data-testid={`product-wishlist-btn-${product.id}`}
                onClick={handleWishlist}
                className={`oaa-action-btn ${isFavorited ? 'oaa-action-btn--wish-active' : ''}`}
                title={wishlistCopy.label}
                aria-label={wishlistCopy.ariaLabel}
                aria-pressed={isFavorited}
              >
                <Heart className={`w-3.5 h-3.5 ${isFavorited ? 'fill-current text-white' : ''}`} />
              </button>
              <span
                role="tooltip"
                data-testid={`product-wishlist-tooltip-${product.id}`}
                className="oaa-compare-tooltip"
              >
                {wishlistCopy.label}
              </span>
            </div>

            <div className="oaa-compare-wrap">
              <button
                type="button"
                data-testid={`product-compare-btn-${product.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isCompared) {
                    removeFromCompare(product.id);
                  } else {
                    addToCompare(product);
                  }
                }}
                className={`oaa-action-btn ${isCompared ? 'oaa-action-btn--compare-active' : ''}`}
                title={
                  isCompared
                    ? lang === 'ar'
                      ? 'إزالة من المقارنة'
                      : 'Remove from Compare'
                    : lang === 'ar'
                    ? 'إضافة إلى المقارنة'
                    : 'Add to Compare'
                }
                aria-label={
                  isCompared
                    ? lang === 'ar'
                      ? 'إزالة من المقارنة'
                      : 'Remove from Compare'
                    : lang === 'ar'
                    ? 'إضافة إلى المقارنة'
                    : 'Add to Compare'
                }
              >
                <Scale className="w-3.5 h-3.5" />
              </button>
              <span
                role="tooltip"
                data-testid={`product-compare-tooltip-${product.id}`}
                className="oaa-compare-tooltip"
              >
                {isCompared
                  ? lang === 'ar'
                    ? 'إزالة من المقارنة'
                    : 'Remove from Compare'
                  : lang === 'ar'
                  ? 'إضافة إلى المقارنة'
                  : 'Add to Compare'}
              </span>
            </div>

            <button
              type="button"
              data-testid={`product-share-btn-${product.id}`}
              disabled={shareStatus === 'sharing'}
              onClick={async (e) => {
                e.stopPropagation();
                if (typeof window === 'undefined') return;
                setShareStatus('sharing');
                const defaults = resolveDefaultCartSelection(product);
                const outcome = await shareProductWithWebShareApi(product, {
                  origin: window.location.origin,
                  lang,
                  storeName: storeSettings.storeName || 'ON ALAA STORE',
                  activePrice: vm.pricing.salePrice,
                  selectedVariant: defaults.selectedVariant,
                  selectedColor: defaults.selectedColor,
                  activeImageUrl: defaults.selectedColorImage || primaryCardImage,
                });

                if (shareTimerRef.current !== null) {
                  window.clearTimeout(shareTimerRef.current);
                  shareTimerRef.current = null;
                }

                if (outcome.status === 'shared-with-image' || outcome.status === 'shared-link') {
                  setShareStatus('shared');
                  shareTimerRef.current = window.setTimeout(() => setShareStatus('idle'), 2000);
                } else if (outcome.status === 'copied') {
                  setShareStatus('copied');
                  shareTimerRef.current = window.setTimeout(() => setShareStatus('idle'), 2000);
                } else {
                  setShareStatus('idle');
                }
              }}
              className={`oaa-action-btn ${
                shareStatus === 'shared' || shareStatus === 'copied'
                  ? '!bg-emerald-50 !border-emerald-300 !text-emerald-600 dark:!bg-emerald-950/60 dark:!border-emerald-700 dark:!text-emerald-300'
                  : ''
              }`}
              title={
                shareStatus === 'copied'
                  ? lang === 'ar'
                    ? 'تم نسخ الرابط'
                    : 'Link Copied'
                  : shareStatus === 'shared'
                  ? lang === 'ar'
                    ? 'تمت المشاركة'
                    : 'Shared'
                  : lang === 'ar'
                  ? 'مشاركة المنتج'
                  : 'Share Product'
              }
              aria-label={
                shareStatus === 'copied'
                  ? lang === 'ar'
                    ? 'تم نسخ رابط المنتج'
                    : 'Product link copied'
                  : shareStatus === 'shared'
                  ? lang === 'ar'
                    ? 'تمت مشاركة المنتج'
                    : 'Product shared'
                  : lang === 'ar'
                  ? 'مشاركة المنتج'
                  : 'Share Product'
              }
            >
              {shareStatus === 'shared' || shareStatus === 'copied' ? (
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {/* Hover Quick View Trigger */}
          <button
            type="button"
            onClick={handleQuickView}
            className="quick-view-eye-overlay absolute inset-0 m-auto w-9 h-9 rounded-full bg-white/95 dark:bg-[#0E1726]/95 hover:bg-[#0070F3] hover:text-white text-[#0F172A] dark:text-[#F8FAFC] border border-[#E5E7EB] dark:border-[#1E293B] shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] transition-all duration-200 z-20 cursor-pointer transform scale-90 group-hover:scale-100"
            title={lang === 'ar' ? 'معاينة سريعة' : 'Quick View'}
            aria-label={lang === 'ar' ? 'معاينة سريعة' : 'Quick View'}
          >
            <Eye className="w-4 h-4" />
          </button>
        </div>

        {/* Full-Width Light Yellow-Gold Offer Banner Directly Below Product Image */}
        {offerBannerLabel ? (
          <button
            type="button"
            onClick={handleOpenQuickSpecs}
            className="oaa-offer-banner oaa-offer-banner--interactive"
            data-testid={`product-offer-banner-${product.id}`}
            aria-label={
              lang === 'ar'
                ? `عرض المواصفات السريعة لـ ${vm.displayTitle}`
                : `Quick specifications for ${vm.displayTitle}`
            }
          >
            {offerBannerLabel}
          </button>
        ) : (
          <div className="oaa-media-hairline" aria-hidden="true" />
        )}
      </div>

      {/* Equal-Height Content Body */}
      <div className="oaa-card-body">
        {/* 1. Product Title & Brand (Clean 2-line sans-serif) */}
        <h3 className="oaa-title">
          <a
            href={`/product/${encodeURIComponent(product.id)}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              viewProductDetail(product.id, false);
            }}
            className="hover:text-[#0070F3] dark:hover:text-[#38BDF8] hover:underline focus:outline-none"
            title={`${vm.displayTitle} ${vm.brandLabel}`}
          >
            <span>{vm.displayTitle}</span>{' '}
            <span className="oaa-title-brand">{vm.brandLabel}</span>
          </a>
        </h3>

        {/* 2. Price & Discount (Left) + Star Rating & Sold Social Proof (Bottom-Right) */}
        <div className="oaa-pricing-split">
          <div className="oaa-price-col">
            <div className="oaa-price-top-row">
              <span
                className="oaa-sale-price-red"
                data-testid={`product-sale-price-${product.id}`}
              >
                {vm.pricing.formattedSalePrice}
              </span>
              {vm.pricing.discountPercent > 0 && (
                <button
                  type="button"
                  onClick={handleOpenQuickSpecs}
                  className="oaa-discount-tag oaa-discount-tag--interactive"
                  data-testid={`product-discount-tag-${product.id}`}
                  title={lang === 'ar' ? 'المواصفات السريعة' : 'Quick Specs'}
                  aria-label={
                    lang === 'ar'
                      ? `خصم ${vm.pricing.discountPercent}% - عرض المواصفات السريعة لـ ${vm.displayTitle}`
                      : `${vm.pricing.discountPercent}% off - view quick specifications for ${vm.displayTitle}`
                  }
                >
                  -{vm.pricing.discountPercent}%
                </button>
              )}
            </div>

            {vm.pricing.formattedRegularPrice && (
              <span
                className="oaa-regular-price-strike"
                data-testid={`product-original-price-${product.id}`}
              >
                {vm.pricing.formattedRegularPrice}
              </span>
            )}
          </div>

          <div className="oaa-proof-col">
            <span className="oaa-proof-rating">
              <Star className="w-3 h-3 text-[#F59E0B] fill-[#F59E0B] shrink-0" />
              <span>{vm.ratingDecimal}</span>
              <span className="oaa-proof-reviews">({vm.reviewCount})</span>
            </span>
            <span className="oaa-proof-sold">{vm.soldLabel}</span>
          </div>
        </div>

        {/* Optional Specs in List/Column Mode */}
        {layout === 'column' && product.specifications && product.specifications.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {product.specifications.slice(0, 3).map((spec, i) => (
              <span
                key={i}
                className="text-[11px] text-[#64748B] dark:text-slate-300"
              >
                {spec.label}: <strong className="text-[#0F172A] dark:text-white">{spec.value}</strong>
                {i < Math.min(product.specifications.length, 3) - 1 ? ' · ' : ''}
              </span>
            ))}
          </div>
        )}

        {vm.isOutOfStock && (
          <div className="mt-2.5">
            <NotifyMeControl product={product} lang={lang} variant="compact" />
          </div>
        )}

        {/* 3. Footer Action Items: Clickable Red "express" Badge (Left) + Secondary Quick Specs & Square Cart Buttons (Right) */}
        <div className="oaa-card-footer-bar">
          <button
            type="button"
            onClick={handleOpenQuickSpecs}
            className="oaa-express-badge oaa-express-badge--interactive"
            data-testid={`product-express-badge-${product.id}`}
            title={lang === 'ar' ? 'عرض المواصفات السريعة' : 'Quick Specs'}
            aria-label={
              lang === 'ar'
                ? `إكسبرس - عرض المواصفات السريعة لـ ${vm.displayTitle}`
                : `Express - view quick specifications for ${vm.displayTitle}`
            }
          >
            <Truck className="w-3 h-3 text-white shrink-0 stroke-[2.25]" />
            <span>{lang === 'ar' ? 'إكسبرس' : 'express'}</span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleOpenQuickSpecs}
              data-testid={`product-specs-btn-${product.id}`}
              className="oaa-specs-square-btn"
              title={lang === 'ar' ? 'المواصفات السريعة' : 'Quick Specs'}
              aria-label={
                lang === 'ar'
                  ? `عرض المواصفات السريعة لـ ${vm.displayTitle}`
                  : `View quick specifications for ${vm.displayTitle}`
              }
            >
              <SlidersHorizontal className="w-3.5 h-3.5 stroke-[2]" />
            </button>

            <button
              type="button"
              disabled={vm.isOutOfStock}
              onClick={handleAddToCart}
              data-testid={`product-cart-btn-${product.id}`}
              className={`oaa-cart-square-btn ${justAdded ? 'oaa-cart-square-btn--added' : ''}`}
              title={
                vm.isOutOfStock
                  ? lang === 'ar'
                    ? 'نفدت الكمية'
                    : 'Out of Stock'
                  : justAdded
                  ? lang === 'ar'
                    ? 'تمت الإضافة للسلة!'
                    : 'Added to Cart!'
                  : lang === 'ar'
                  ? 'أضف إلى السلة'
                  : 'Add to Cart'
              }
              aria-label={
                vm.isOutOfStock
                  ? lang === 'ar'
                    ? `${vm.displayTitle} نفدت الكمية`
                    : `${vm.displayTitle} Out of Stock`
                  : lang === 'ar'
                  ? `أضف ${vm.displayTitle} إلى السلة`
                  : `Add ${vm.displayTitle} to Cart`
              }
            >
              {justAdded ? (
                <Check className="w-4 h-4 stroke-[2.5]" />
              ) : (
                <ShoppingCart className="w-4 h-4 stroke-[1.9]" />
              )}
            </button>
          </div>
        </div>
      </div>
    </motion.article>
  );
};

