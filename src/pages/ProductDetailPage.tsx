import React, { useState, useEffect, useRef } from 'react';
import { useShop } from '../context/ShopContext';
import { ProductCard } from '../components/ProductCard';
import { openExternalUrl } from '../utils/navigation';
import { addProductReview } from '../services/storageService';
import { fetchProductByIdCachedOrCloud } from '../services/productFirestoreService';
import { RecentlyViewedCarousel } from '../components/RecentlyViewedCarousel';
import { ProductLuxuryShowcase, ProductShareTriggerContext } from '../components/ProductLuxuryShowcase';
import { ProductDetailTabs } from '../components/ProductDetailTabs';
import { ProductFaqAccordion } from '../components/ProductFaqAccordion';
import { Product, ProductVariant } from '../types';
import {
  injectProductBreadcrumbJsonLdSchema,
  injectProductJsonLdSchema,
} from '../utils/productJsonLdInjector';
import { resolveStoreLogoUrl } from '../utils/storeSettingsHelpers';
import { shareProductWithWebShareApi } from '../utils/productShareHelpers';
import { resolveCatalogProductAliasId } from '../utils/catalogMergeHelpers';


export const ProductDetailPage: React.FC = () => {
  const {
    lang,
    t,
    products,
    categories,
    selectedProductId,
    selectedVariantId,
    selectedProductColor,
    setSelectedVariantId,
    setSelectedProductColor,
    setActiveDetailProductOverride,
    addToCart,
    toggleWishlist,
    isInWishlist,
    setCurrentView,
    selectCategory,
    storeSettings,
    isInCompare,
    addToCompare,
    removeFromCompare,
    setIsCompareModalOpen,
    setSpinPreviewProduct,
    recordProductView,
    refreshData,
  } = useShop();

  const [cloudResolvedProduct, setCloudResolvedProduct] = useState<Product | null>(null);
  const [settledProductId, setSettledProductId] = useState<string | null>(null);
  const canonicalSelectedId = selectedProductId
    ? resolveCatalogProductAliasId(selectedProductId)
    : undefined;
  const cachedMatch = canonicalSelectedId
    ? products.find((p) => p.id === canonicalSelectedId || p.id === selectedProductId)
    : undefined;
  const activeCloudMatch =
    cloudResolvedProduct &&
    (cloudResolvedProduct.id === canonicalSelectedId || cloudResolvedProduct.id === selectedProductId)
      ? cloudResolvedProduct
      : null;
  const isResolvingCloud = Boolean(
    canonicalSelectedId &&
      !cachedMatch &&
      !activeCloudMatch &&
      settledProductId !== selectedProductId
  );
  const product = cachedMatch || activeCloudMatch || (isResolvingCloud ? undefined : products[0]);

  const [copiedShare, setCopiedShare] = useState(false);
  const [shareStatus, setShareStatus] = useState<'idle' | 'sharing' | 'shared' | 'copied'>('idle');
  const shareTimerRef = useRef<number | null>(null);

  // Review submission form state
  const [newReviewName, setNewReviewName] = useState('');
  const [newReviewRating, setNewReviewRating] = useState(5);
  const [newReviewComment, setNewReviewComment] = useState('');
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  const productsRef = useRef(products);
  productsRef.current = products;

  useEffect(() => {
    let active = true;
    const targetId = selectedProductId?.trim();
    const resolvedTargetId = targetId ? resolveCatalogProductAliasId(targetId) : '';
    if (!targetId) {
      setCloudResolvedProduct(null);
      setSettledProductId(null);
      setActiveDetailProductOverride(null);
      return;
    }

    const inCache = productsRef.current.find(
      (p) => p.id === resolvedTargetId || p.id === targetId
    );
    if (inCache) {
      setCloudResolvedProduct(null);
      setSettledProductId(targetId);
      setActiveDetailProductOverride(null);
      return;
    }

    fetchProductByIdCachedOrCloud(targetId, productsRef.current)
      .then((found) => {
        if (!active) return;
        setSettledProductId(targetId);
        if (found) {
          setCloudResolvedProduct(found);
          setActiveDetailProductOverride(found);
        }
      })
      .catch(() => {
        if (active) {
          setSettledProductId(targetId);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedProductId, setActiveDetailProductOverride]);

  useEffect(() => {
    setCopiedShare(false);
    setShareStatus('idle');
    setReviewSubmitted(false);
    if (product?.id) {
      recordProductView(product.id);
    }
    return () => {
      if (shareTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(shareTimerRef.current);
        shareTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  // Dynamically inject Schema.org Product and BreadcrumbList JSON-LD markup for Google Search Rich Results
  useEffect(() => {
    if (!product?.id || typeof window === 'undefined') return undefined;
    const sharedOptions = {
      origin: window.location.origin,
      storeName: storeSettings.storeName || 'ON ALAA STORE',
      lang,
      fallbackImage: resolveStoreLogoUrl(storeSettings.logoUrl),
      categories,
      selectedVariantId,
      selectedColor: selectedProductColor,
    };
    const cleanupProduct = injectProductJsonLdSchema(product, sharedOptions);
    const cleanupBreadcrumb = injectProductBreadcrumbJsonLdSchema(product, sharedOptions);
    return () => {
      cleanupProduct();
      cleanupBreadcrumb();
    };
  }, [
    product,
    categories,
    storeSettings.storeName,
    storeSettings.logoUrl,
    lang,
    selectedVariantId,
    selectedProductColor,
  ]);

  if (!product) {
    if (isResolvingCloud) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center px-4" data-testid="pdp-loading-state">
          <div className="w-8 h-8 border-2 border-[#C82328] border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }
    return null;
  }

  const handleAddToCart = (
    prod: Product,
    qty: number,
    selectedColor?: string,
    selectedVariant?: ProductVariant,
    selectedColorImage?: string,
    colorPriceAdjustment?: number
  ) => {
    addToCart(prod, qty, selectedColor, selectedVariant, selectedColorImage, colorPriceAdjustment);
  };

  const handleDirectOrder = (
    prod: Product,
    qty: number,
    selectedColor?: string,
    selectedVariant?: ProductVariant,
    selectedColorImage?: string,
    colorPriceAdjustment?: number
  ) => {
    addToCart(prod, qty, selectedColor, selectedVariant, selectedColorImage, colorPriceAdjustment);
    setCurrentView('checkout');
  };

  const handleWhatsAppInquiry = (ctx: {
    fullTitle: string;
    activePrice: number;
    activeSku: string;
    selectedColor?: string;
    selectedCapacity?: string;
  }) => {
    const cleanPhone =
      (storeSettings.whatsapp || '96170773067').replace(/[^\d]/g, '') || '96170773067';
    const msg =
      `Hello ON ALAA STORE (${storeSettings.whatsapp || '70 773 067'})! I'm inquiring about: ` +
      `${ctx.fullTitle} (SKU: ${ctx.activeSku}, Price: $${ctx.activePrice.toFixed(2)}` +
      (ctx.selectedCapacity ? `, Capacity: ${ctx.selectedCapacity}` : '') +
      `). Is it available for delivery in Lebanon?`;
    openExternalUrl(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`);
  };

  const handleShare = async (ctx: ProductShareTriggerContext) => {
    if (typeof window === 'undefined') return;
    setShareStatus('sharing');

    const outcome = await shareProductWithWebShareApi(
      product,
      {
        origin: window.location.origin,
        lang,
        storeName: storeSettings.storeName || 'ON ALAA STORE',
        activePrice: ctx.activePrice,
        selectedVariant: ctx.selectedVariant,
        selectedColor: ctx.selectedColor,
        selectedCapacity: ctx.activeCapacityLabel,
        activeImageUrl: ctx.activeHeroImageUrl,
      },
      {
        preloadedImageFile: ctx.preloadedImageFile,
      }
    );

    if (shareTimerRef.current !== null) {
      window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = null;
    }

    if (outcome.status === 'shared-with-image' || outcome.status === 'shared-link') {
      setCopiedShare(false);
      setShareStatus('shared');
      shareTimerRef.current = window.setTimeout(() => setShareStatus('idle'), 2200);
    } else if (outcome.status === 'copied') {
      setCopiedShare(true);
      setShareStatus('copied');
      shareTimerRef.current = window.setTimeout(() => {
        setCopiedShare(false);
        setShareStatus('idle');
      }, 2200);
    } else {
      setCopiedShare(false);
      setShareStatus('idle');
    }
  };

  const handleCategoryNavigation = () => {
    const matched = categories.find(
      (c) => c.name.toLowerCase() === product.category.toLowerCase()
    );
    if (matched) {
      selectCategory(matched.slug);
    } else {
      selectCategory(null);
      setCurrentView('products');
    }
  };

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReviewName.trim() || !newReviewComment.trim()) return;

    const res = addProductReview(
      product.id,
      {
        userName: newReviewName.trim(),
        rating: newReviewRating,
        comment: newReviewComment.trim(),
      },
      product
    );

    if (res) {
      refreshData();
    }

    setReviewSubmitted(true);
    setNewReviewName('');
    setNewReviewComment('');
  };

  const relatedProducts = products
    .filter(
      (p) => p.id !== product.id && (p.category === product.category || p.brand === product.brand)
    )
    .slice(0, 4);

  return (
    <div className="py-8 md:py-12 bg-[#FFFFFF] dark:bg-[#0B1120] min-h-[100dvh] w-full transition-colors duration-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Clean Minimal Breadcrumb + 3D Stage Shortcut for Mobile Phones */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-2 text-xs text-[#64748B] dark:text-slate-400 overflow-x-auto whitespace-nowrap pb-1"
          >
            <button
              type="button"
              onClick={() => setCurrentView('home')}
              className="hover:text-[#0A0F2C] dark:hover:text-white cursor-pointer transition-colors"
            >
              {lang === 'ar' ? 'الرئيسية' : 'Home'}
            </button>
            <span aria-hidden="true">/</span>
            <button
              type="button"
              onClick={handleCategoryNavigation}
              className="hover:text-[#0A0F2C] dark:hover:text-white cursor-pointer transition-colors"
            >
              {product.category}
            </button>
            <span aria-hidden="true">/</span>
            <span className="text-[#0A0F2C] dark:text-slate-200 font-semibold truncate max-w-xs">
              {product.brand}
            </span>
          </nav>
        </div>

        {/* Above-the-Fold Clean Minimalist Luxury Product Showcase */}
        <ProductLuxuryShowcase
          product={product}
          categories={categories}
          initialVariantId={selectedVariantId || undefined}
          lang={lang}
          mode="page"
          whatsappNumber={storeSettings.whatsapp}
          storeName={storeSettings.storeName}
          isFavorited={isInWishlist(product.id)}
          isCompared={isInCompare(product.id)}
          onToggleWishlist={() => toggleWishlist(product.id)}
          onToggleCompare={() => {
            if (isInCompare(product.id)) {
              removeFromCompare(product.id);
            } else {
              const res = addToCompare(product);
              if (res.success) {
                setIsCompareModalOpen(true);
              }
            }
          }}
          onAddToCart={handleAddToCart}
          onDirectOrder={handleDirectOrder}
          onWhatsAppInquiry={handleWhatsAppInquiry}
          onOpenSpinPreview={(prod) => setSpinPreviewProduct(prod)}
          onShare={handleShare}
          shareCopied={copiedShare}
          shareStatus={shareStatus}
          onSelectionChange={({ variantId, color }) => {
            setSelectedVariantId(variantId);
            setSelectedProductColor(color);
          }}
        />

        {/* Below-the-Fold Full-Width Tabbed Navigation (Description / Shipping & Exchange / Warranty) */}
        <ProductDetailTabs
          product={product}
          lang={lang}
          storeNameAr={storeSettings.storeNameAr}
          writeReviewLabel={t.writeReview}
          fullNameLabel={t.fullName}
          newReviewName={newReviewName}
          setNewReviewName={setNewReviewName}
          newReviewRating={newReviewRating}
          setNewReviewRating={setNewReviewRating}
          newReviewComment={newReviewComment}
          setNewReviewComment={setNewReviewComment}
          reviewSubmitted={reviewSubmitted}
          onResetReviewSubmitted={() => setReviewSubmitted(false)}
          onReviewSubmit={handleReviewSubmit}
        />

        {/* Collapsible Product FAQs (Firestore-backed with instant local fallback) */}
        <ProductFaqAccordion
          product={product}
          lang={lang}
          storeSettings={storeSettings}
        />

        <div className="mt-12 space-y-12">
          <RecentlyViewedCarousel excludeProductId={product.id} />

          {/* Related Products */}
          {relatedProducts.length > 0 && (
            <div className="space-y-6 pt-6 border-t border-[#E2E8F0] dark:border-slate-800">
              <h2 className="text-lg font-semibold text-[#0A0F2C] dark:text-[#F8FAFC]">
                {lang === 'ar' ? 'أجهزة ذات صلة قد تهمك' : 'Related Products'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {relatedProducts.map((rel) => (
                  <ProductCard key={rel.id} product={rel} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
