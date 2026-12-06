import React, { useEffect } from 'react';
import { useShop } from '../context/ShopContext';
import { resolveStoreLogoUrl } from '../utils/storeSettingsHelpers';
import { seoMetaManager } from '../utils/seoMetaManager';

export const SEOHead: React.FC = () => {
  const {
    currentView,
    selectedProductId,
    selectedVariantId,
    selectedProductColor,
    activeDetailProductOverride,
    selectedCategorySlug,
    selectedBrandName,
    productCollectionPreset,
    searchQuery,
    sharedWishlistId,
    sharedWishlistItemsParam,
    lang,
    products,
    categories,
    brands,
    storeSettings,
  } = useShop();

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const activeProduct =
      (selectedProductId ? products.find((p) => p.id === selectedProductId) : undefined) ||
      (activeDetailProductOverride && activeDetailProductOverride.id === selectedProductId
        ? activeDetailProductOverride
        : undefined);

    const activeCategory = selectedCategorySlug
      ? categories.find(
          (c) => c.slug.toLowerCase() === selectedCategorySlug.trim().toLowerCase()
        )
      : undefined;

    seoMetaManager.updateForRoute({
      currentView,
      activeProduct,
      selectedProductId,
      selectedVariantId,
      selectedColor: selectedProductColor,
      activeCategory,
      selectedCategorySlug,
      selectedBrandName,
      productCollectionPreset,
      searchQuery,
      sharedWishlistId,
      sharedWishlistItems: sharedWishlistItemsParam,
      products,
      categories,
      brands,
      lang,
      storeSettings,
      storeName: storeSettings.storeName || 'ON ALAA STORE',
      logoUrl: resolveStoreLogoUrl(storeSettings.logoUrl),
      origin: window.location.origin,
      pathname: window.location.pathname,
    });
  }, [
    currentView,
    selectedProductId,
    selectedVariantId,
    selectedProductColor,
    activeDetailProductOverride,
    selectedCategorySlug,
    selectedBrandName,
    productCollectionPreset,
    searchQuery,
    sharedWishlistId,
    sharedWishlistItemsParam,
    lang,
    products,
    categories,
    brands,
    storeSettings,
  ]);

  return null;
};
