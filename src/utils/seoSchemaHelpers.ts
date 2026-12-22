import { Category, Language, Product, ProductVariant, StoreSettings } from '../types';
import {
  calculateVariantUnitPrice,
  getProductColorNames,
  getProductColorOptions,
  isStructuredColorOption,
  resolveColorShowcaseImage,
} from './colorVariantHelpers';
import { normalizeLocalAssetPath } from './localAssetRecovery';

export interface ProductSchemaBuildOptions {
  origin: string;
  storeName: string;
  lang: Language;
  fallbackImage?: string;
  selectedVariantId?: string | null;
  selectedColor?: string | null;
}

export interface StructuredDataGraphParams {
  currentView: string;
  activeProduct?: Product;
  selectedVariantId?: string | null;
  selectedColor?: string | null;
  products: Product[];
  categories?: Category[];
  activeCategory?: Category;
  selectedBrandName?: string | null;
  lang: Language;
  storeSettings: StoreSettings;
  origin: string;
  metaDescription: string;
  canonicalUrl: string;
  logoUrl: string;
}

export interface ProductBreadcrumbBuildOptions {
  origin: string;
  storeName: string;
  lang: Language;
  categories?: readonly Category[];
  activeCategory?: Category;
  canonicalUrl?: string;
}

const VALID_GTIN_REGEX = /^\d{8}(\d{4,6})?$/;

export function resolveSchemaUrl(url: string | undefined, origin: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return undefined;
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (/^https?:\/\//i.test(trimmed)) {
    if (trimmed === cleanOrigin || trimmed.startsWith(`${cleanOrigin}/`)) {
      return trimmed;
    }
    const unwrapped = normalizeLocalAssetPath(trimmed);
    if (unwrapped && unwrapped.startsWith('/')) {
      return `${cleanOrigin}${unwrapped}`;
    }
    return undefined;
  }
  if (trimmed.startsWith('//')) return undefined;
  const normalized = normalizeLocalAssetPath(trimmed);
  if (!normalized || !normalized.startsWith('/')) return undefined;
  return `${cleanOrigin}${normalized}`;
}

export function collectProductSchemaImages(
  product: Product,
  origin: string,
  fallbackImage?: string,
  priorityImage?: string
): string[] {
  const seen = new Set<string>();
  const add = (candidate?: string) => {
    const resolved = resolveSchemaUrl(candidate, origin);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
    }
  };

  if (priorityImage) {
    add(priorityImage);
  }
  if (Array.isArray(product.images)) {
    product.images.forEach(add);
  }
  if (Array.isArray(product.colors)) {
    product.colors.forEach((entry) => {
      if (isStructuredColorOption(entry) && entry.imageUrl) {
        add(entry.imageUrl);
      }
    });
  }
  if (product.colorImages && typeof product.colorImages === 'object') {
    Object.values(product.colorImages).forEach(add);
  }
  if (Array.isArray(product.variants)) {
    product.variants.forEach((v) => add(v.image));
  }
  if (seen.size === 0 && fallbackImage) {
    add(fallbackImage);
  }
  return Array.from(seen);
}

function resolveProductOfferContext(
  product: Product,
  options: Pick<ProductSchemaBuildOptions, 'origin' | 'selectedVariantId' | 'selectedColor'>
): {
  activeVariant?: ProductVariant;
  effectivePrice: number;
  effectiveStock: number;
  effectiveSku: string;
  priorityImage?: string;
} {
  const activeVariant =
    options.selectedVariantId && Array.isArray(product.variants)
      ? product.variants.find((v) => v.id === options.selectedVariantId)
      : undefined;

  const colorOptions = getProductColorOptions(product);
  const activeColorOption = options.selectedColor
    ? colorOptions.find(
        (opt) => opt.name.trim().toLowerCase() === options.selectedColor!.trim().toLowerCase()
      )
    : undefined;

  const basePrice =
    activeVariant && Number.isFinite(activeVariant.price) && activeVariant.price >= 0
      ? activeVariant.price
      : Number(product.price) || 0;
  const isColorOnlyVariant = Boolean(activeVariant?.id?.startsWith('var-color-'));
  const effectivePrice = calculateVariantUnitPrice(
    basePrice,
    isColorOnlyVariant ? undefined : activeColorOption
  );

  const effectiveStock =
    activeVariant && typeof activeVariant.stock === 'number' && Number.isFinite(activeVariant.stock)
      ? activeVariant.stock
      : Number(product.stock) || 0;

  const effectiveSku = (activeVariant?.sku || product.sku || product.id).trim();
  const priorityImage =
    activeVariant?.image ||
    activeColorOption?.imageUrl ||
    resolveColorShowcaseImage(product, options.selectedColor || undefined);

  return {
    activeVariant,
    effectivePrice,
    effectiveStock,
    effectiveSku,
    priorityImage,
  };
}

export function buildProductOfferSchema(
  product: Product,
  options: ProductSchemaBuildOptions
): Record<string, unknown> {
  const cleanOrigin = options.origin.replace(/\/+$/, '');
  const productUrl = `${cleanOrigin}/product/${encodeURIComponent(product.id)}`;
  const { effectivePrice, effectiveStock, effectiveSku } = resolveProductOfferContext(product, options);
  const priceValidUntil =
    product.offerExpiresAt && /^\d{4}-\d{2}-\d{2}/.test(product.offerExpiresAt)
      ? product.offerExpiresAt.slice(0, 10)
      : '2027-12-31';

  return {
    '@type': 'Offer',
    url: productUrl,
    priceCurrency: 'USD',
    price: Number(Number(effectivePrice || 0).toFixed(2)),
    ...(effectiveSku ? { sku: effectiveSku } : {}),
    priceValidUntil,
    itemCondition: 'https://schema.org/NewCondition',
    availability:
      effectiveStock > 0
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
    seller: {
      '@type': 'ElectronicsStore',
      '@id': `${cleanOrigin}/#organization`,
      name: options.storeName,
    },
    shippingDetails: {
      '@type': 'OfferShippingDetails',
      shippingDestination: {
        '@type': 'DefinedRegion',
        addressCountry: 'LB',
      },
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        handlingTime: {
          '@type': 'QuantitativeValue',
          minValue: 0,
          maxValue: 1,
          unitCode: 'DAY',
        },
        transitTime: {
          '@type': 'QuantitativeValue',
          minValue: 1,
          maxValue: 2,
          unitCode: 'DAY',
        },
      },
    },
    hasMerchantReturnPolicy: {
      '@type': 'MerchantReturnPolicy',
      applicableCountry: 'LB',
      returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
      merchantReturnDays: 3,
      returnMethod: 'https://schema.org/ReturnInStore',
    },
  };
}

export function buildProductSchema(
  product: Product,
  options: ProductSchemaBuildOptions
): Record<string, unknown> {
  const cleanOrigin = options.origin.replace(/\/+$/, '');
  const productUrl = `${cleanOrigin}/product/${encodeURIComponent(product.id)}`;
  const localizedName =
    options.lang === 'ar' ? product.nameAr || product.name : product.name;
  const localizedDescription =
    options.lang === 'ar'
      ? product.descriptionAr || product.description
      : product.description;

  const { effectiveSku, priorityImage } = resolveProductOfferContext(product, options);
  const images = collectProductSchemaImages(
    product,
    cleanOrigin,
    options.fallbackImage,
    priorityImage
  );

  const schema: Record<string, unknown> = {
    '@type': 'Product',
    '@id': `${productUrl}#product`,
    name: localizedName,
    url: productUrl,
    description:
      localizedDescription ||
      `${product.name} by ${product.brand} — Genuine electronics with official warranty from ${options.storeName}.`,
    sku: effectiveSku,
    mpn: product.id,
    category: product.subcategory
      ? `${product.category} > ${product.subcategory}`
      : product.category,
    brand: {
      '@type': 'Brand',
      name: product.brand,
    },
    offers: buildProductOfferSchema(product, options),
  };

  if (images.length > 0) {
    schema.image = images;
  }

  if (product.barcode && VALID_GTIN_REGEX.test(product.barcode.trim())) {
    schema.gtin = product.barcode.trim();
  }

  const colorNames = getProductColorNames(product);
  const cleanSelectedColor = options.selectedColor?.trim();
  if (cleanSelectedColor) {
    schema.color = cleanSelectedColor;
  } else if (colorNames.length > 0) {
    schema.color = colorNames.length === 1 ? colorNames[0] : colorNames;
  }

  if (Array.isArray(product.specifications) && product.specifications.length > 0) {
    schema.additionalProperty = product.specifications.slice(0, 20).map((spec) => ({
      '@type': 'PropertyValue',
      ...(spec.group ? { propertyID: spec.group } : {}),
      name: spec.label,
      value: spec.value,
    }));
  }

  const aggregateRating = buildAggregateRatingSchema(product);
  if (aggregateRating) {
    schema.aggregateRating = aggregateRating;
  }

  const storedReviews = Array.isArray(product.reviews) ? product.reviews : [];
  if (storedReviews.length > 0) {
    const defaultAuthor = options.lang === 'ar' ? 'عميل موثق' : 'Verified Customer';
    schema.review = storedReviews.slice(0, 10).map((rev) => ({
      '@type': 'Review',
      author: {
        '@type': 'Person',
        name: (rev.userName || '').trim() || defaultAuthor,
      },
      datePublished: rev.date,
      reviewBody: rev.comment,
      reviewRating: {
        '@type': 'Rating',
        ratingValue: Math.min(5, Math.max(1, Number(rev.rating) || 5)),
        bestRating: 5,
        worstRating: 1,
      },
    }));
  }

  return schema;
}

/**
 * Builds a Google-compliant Schema.org `AggregateRating` object strictly from real
 * review counts / stored reviews, clamped to `[1, 5]`. Returns `undefined` when no
 * verified ratings or reviews exist to avoid synthetic review-snippet spam.
 */
export function buildAggregateRatingSchema(
  product: Pick<Product, 'rating' | 'reviewCount' | 'reviews'>
): Record<string, unknown> | undefined {
  const storedReviews = Array.isArray(product.reviews) ? product.reviews : [];
  const validReviewRatings = storedReviews
    .map((rev) => Number(rev?.rating))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);

  const declaredReviewCount = Number(product.reviewCount);
  const safeDeclaredCount =
    Number.isFinite(declaredReviewCount) && declaredReviewCount > 0
      ? Math.floor(declaredReviewCount)
      : 0;
  const effectiveReviewCount = Math.max(safeDeclaredCount, storedReviews.length);

  if (effectiveReviewCount <= 0) {
    return undefined;
  }

  const rawProductRating = Number(product.rating);
  let resolvedRating: number;
  if (Number.isFinite(rawProductRating) && rawProductRating > 0) {
    resolvedRating = rawProductRating;
  } else if (validReviewRatings.length > 0) {
    const sum = validReviewRatings.reduce((acc, n) => acc + n, 0);
    resolvedRating = sum / validReviewRatings.length;
  } else {
    return undefined;
  }

  const clampedRating = Number(Math.min(5, Math.max(1, resolvedRating)).toFixed(1));

  return {
    '@type': 'AggregateRating',
    ratingValue: clampedRating,
    reviewCount: effectiveReviewCount,
    ratingCount: effectiveReviewCount,
    bestRating: 5,
    worstRating: 1,
  };
}

/**
 * Builds a clean, non-hash, localized Schema.org `BreadcrumbList` for product detail pages:
 * Store Home → Products → Category (by real slug) → Brand (when distinct) → Product.
 */
export function buildProductBreadcrumbSchema(
  product: Product,
  options: ProductBreadcrumbBuildOptions
): Record<string, unknown> {
  const cleanOrigin = options.origin.replace(/\/+$/, '');
  const productUrl =
    options.canonicalUrl && /^https?:\/\//i.test(options.canonicalUrl) && !options.canonicalUrl.includes('#/')
      ? options.canonicalUrl
      : `${cleanOrigin}/product/${encodeURIComponent(product.id)}`;
  const isArabic = options.lang === 'ar';
  const productCategoryRaw = (product.category || '').trim();
  const productCategoryLower = productCategoryRaw.toLowerCase();

  const matchedCategory =
    options.activeCategory ||
    (Array.isArray(options.categories) && productCategoryLower
      ? options.categories.find(
          (cat) =>
            cat.name.trim().toLowerCase() === productCategoryLower ||
            cat.slug.trim().toLowerCase() === productCategoryLower ||
            (cat.nameAr || '').trim().toLowerCase() === productCategoryLower
        )
      : undefined);

  const items: Array<{ '@type': 'ListItem'; position: number; name: string; item: string }> = [
    {
      '@type': 'ListItem',
      position: 1,
      name: options.storeName || 'ON ALAA STORE',
      item: `${cleanOrigin}/`,
    },
    {
      '@type': 'ListItem',
      position: 2,
      name: isArabic ? 'المنتجات' : 'Products',
      item: `${cleanOrigin}/products`,
    },
  ];

  const categoryName = matchedCategory
    ? isArabic
      ? matchedCategory.nameAr || matchedCategory.name
      : matchedCategory.name
    : productCategoryRaw;

  if (categoryName) {
    const categoryUrl = matchedCategory?.slug
      ? `${cleanOrigin}/category/${encodeURIComponent(matchedCategory.slug.trim())}`
      : `${cleanOrigin}/products`;
    items.push({
      '@type': 'ListItem',
      position: items.length + 1,
      name: categoryName,
      item: categoryUrl,
    });
  }

  const brandName = (product.brand || '').trim();
  if (brandName && brandName.toLowerCase() !== categoryName.toLowerCase()) {
    items.push({
      '@type': 'ListItem',
      position: items.length + 1,
      name: brandName,
      item: `${cleanOrigin}/brand/${encodeURIComponent(brandName)}`,
    });
  }

  const localizedProductName = isArabic
    ? product.nameAr || product.name
    : product.name;

  items.push({
    '@type': 'ListItem',
    position: items.length + 1,
    name: localizedProductName,
    item: productUrl,
  });

  return {
    '@type': 'BreadcrumbList',
    '@id': `${productUrl}#breadcrumb`,
    itemListElement: items,
  };
}

export function selectInventoryProductsForSchema(
  products: Product[],
  options: {
    currentView: string;
    activeCategory?: Category;
    selectedBrandName?: string | null;
    maxItems?: number;
  }
): Product[] {
  const maxItems = options.maxItems ?? 24;
  let list = products.filter((p) => p.isPublished !== false);

  if (options.currentView === 'offers') {
    const discounted = list.filter(
      (p) => p.isSpecialOffer || (p.discountPercentage || 0) > 0 || p.originalPrice > p.price
    );
    if (discounted.length > 0) list = discounted;
  } else if (options.currentView === 'products') {
    if (options.activeCategory) {
      const catMatches = list.filter(
        (p) => p.category.toLowerCase() === options.activeCategory!.name.toLowerCase()
      );
      if (catMatches.length > 0) list = catMatches;
    }
    if (options.selectedBrandName) {
      const brandMatches = list.filter(
        (p) => p.brand.toLowerCase() === options.selectedBrandName!.toLowerCase()
      );
      if (brandMatches.length > 0) list = brandMatches;
    }
  }

  const prioritized = [...list].sort((a, b) => {
    const score = (p: Product) =>
      (p.isFeatured ? 4 : 0) + (p.isBestSeller ? 2 : 0) + (p.stock > 0 ? 1 : 0);
    return score(b) - score(a);
  });

  return prioritized.slice(0, maxItems);
}

export function buildInventoryItemListSchema(
  products: Product[],
  options: ProductSchemaBuildOptions & { listName: string; listUrl: string }
): Record<string, unknown> {
  const cleanOrigin = options.origin.replace(/\/+$/, '');
  return {
    '@type': 'ItemList',
    '@id': `${options.listUrl}#inventory`,
    name: options.listName,
    numberOfItems: products.length,
    itemListOrder: 'https://schema.org/ItemListOrderDescending',
    itemListElement: products.map((product, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: `${cleanOrigin}/product/${encodeURIComponent(product.id)}`,
      item: buildProductSchema(product, options),
    })),
  };
}

export function buildStructuredDataGraph(
  params: StructuredDataGraphParams
): Record<string, unknown> {
  const cleanOrigin = params.origin.replace(/\/+$/, '');
  const storeName = params.storeSettings.storeName || 'ON ALAA STORE';
  const resolvedLogo = resolveSchemaUrl(params.logoUrl, cleanOrigin) || `${cleanOrigin}/on-alaa-store-profile.png`;

  const organizationNode: Record<string, unknown> = {
    '@type': 'ElectronicsStore',
    '@id': `${cleanOrigin}/#organization`,
    inLanguage: params.lang,
    name: storeName,
    alternateName: params.storeSettings.storeNameAr || 'متجر ON ALAA STORE',
    description: params.metaDescription,
    url: cleanOrigin,
    telephone: '+96170773067',
    priceRange: '$$',
    image: resolvedLogo,
    logo: resolvedLogo,
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Chouf',
      addressRegion: 'Mount Lebanon',
      addressCountry: 'LB',
    },
    areaServed: {
      '@type': 'Country',
      name: 'Lebanon',
    },
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: [
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
          'Friday',
          'Saturday',
          'Sunday',
        ],
        opens: params.storeSettings.openingSchedule?.openTime || '10:00',
        closes: params.storeSettings.openingSchedule?.closeTime || '22:00',
      },
    ],
    paymentAccepted: 'Cash on Delivery, Whish Money',
    currenciesAccepted: 'USD, LBP',
  };

  const websiteNode: Record<string, unknown> = {
    '@type': 'WebSite',
    '@id': `${cleanOrigin}/#website`,
    url: cleanOrigin,
    name: storeName,
    inLanguage: params.lang,
    publisher: {
      '@id': `${cleanOrigin}/#organization`,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${cleanOrigin}/products?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };

  const graph: Record<string, unknown>[] = [organizationNode, websiteNode];

  const schemaOptions: ProductSchemaBuildOptions = {
    origin: cleanOrigin,
    storeName,
    lang: params.lang,
    fallbackImage: resolvedLogo,
    selectedVariantId: params.selectedVariantId ?? null,
    selectedColor: params.selectedColor ?? null,
  };

  if (params.currentView === 'product-detail' && params.activeProduct) {
    const productNode = buildProductSchema(params.activeProduct, schemaOptions);
    graph.push(productNode);

    graph.push(
      buildProductBreadcrumbSchema(params.activeProduct, {
        origin: cleanOrigin,
        storeName,
        lang: params.lang,
        categories: params.categories,
        activeCategory: params.activeCategory,
        canonicalUrl: params.canonicalUrl,
      })
    );
  } else {
    const inventorySlice = selectInventoryProductsForSchema(params.products, {
      currentView: params.currentView,
      activeCategory: params.activeCategory,
      selectedBrandName: params.selectedBrandName,
      maxItems: 24,
    });

    if (inventorySlice.length > 0) {
      const listName = params.activeCategory
        ? `${params.activeCategory.name} — ${storeName}`
        : params.selectedBrandName
        ? `${params.selectedBrandName} Inventory — ${storeName}`
        : params.currentView === 'offers'
        ? `Special Offers & Tech Deals — ${storeName}`
        : `${storeName} Electronics Inventory`;

      graph.push(
        buildInventoryItemListSchema(inventorySlice, {
          ...schemaOptions,
          listName,
          listUrl: params.canonicalUrl,
        })
      );
    }
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}
