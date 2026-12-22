import {
  Brand,
  Category,
  Language,
  Product,
  StoreSettings,
} from '../types';
import { INITIAL_STORE_SETTINGS } from '../data/initialData';
import type { ProductCollectionPreset } from './navbarMenuHelpers';
import {
  buildDynamicNavigationPath,
  buildRouteSeoMetadata,
  RouteSeoMetadata,
  truncateMetaDescription,
} from './seoMetaHelpers';
import { buildStructuredDataGraph } from './seoSchemaHelpers';
import {
  injectProductJsonLdSchema,
  PRODUCT_BREADCRUMB_JSONLD_SCRIPT_ID,
  removeProductJsonLdSchema,
  serializeJsonLdSafe,
} from './productJsonLdInjector';
import { resolveStoreLogoUrl } from './storeSettingsHelpers';

export const SEO_STRUCTURED_DATA_SCRIPT_ID = 'schema-structured-data';
export const DEFAULT_STORE_ORIGIN = 'https://onalaastore.com';
export const DEFAULT_STORE_NAME = 'ON ALAA STORE';
export const DEFAULT_STORE_LOGO = '/images/on-alaa-store-catalog-og.jpg';
export const SEO_TITLE_MAX_LENGTH = 68;
export const SEO_DESCRIPTION_MIN_LENGTH = 120;
export const SEO_DESCRIPTION_MAX_LENGTH = 160;

export interface SeoMetaElementLike {
  id?: string;
  type?: string;
  textContent: string | null;
  setAttribute: (name: string, value: string) => void;
  getAttribute: (name: string) => string | null;
  removeAttribute: (name: string) => void;
  remove: () => void;
}

export interface SeoMetaDocumentLike {
  title: string;
  documentElement: {
    lang?: string;
    dir?: string;
    setAttribute?: (name: string, value: string) => void;
  } | null;
  head: {
    appendChild: (node: SeoMetaElementLike) => unknown;
  } | null;
  querySelector: (selector: string) => SeoMetaElementLike | null;
  getElementById: (id: string) => SeoMetaElementLike | null;
  createElement: (tagName: string) => SeoMetaElementLike;
}

export interface SeoHistoryLike {
  pushState: (data: unknown, unused: string, url?: string | URL | null) => void;
  replaceState: (data: unknown, unused: string, url?: string | URL | null) => void;
}

export interface SeoLocationLike {
  pathname: string;
  search: string;
  hash?: string;
  origin?: string;
}

export interface SeoRouteUpdateInput {
  currentView: string;
  products?: Product[];
  categories?: Category[];
  brands?: Brand[];
  activeProduct?: Product;
  selectedProductId?: string | null;
  selectedVariantId?: string | null;
  selectedColor?: string | null;
  activeCategory?: Category;
  selectedCategorySlug?: string | null;
  selectedBrandName?: string | null;
  productCollectionPreset?: ProductCollectionPreset;
  searchQuery?: string;
  sharedWishlistId?: string | null;
  sharedWishlistItems?: string | null;
  lang?: Language;
  storeSettings?: StoreSettings;
  storeName?: string;
  logoUrl?: string;
  origin?: string;
  pathname?: string;
  titleOverride?: string;
  descriptionOverride?: string;
  robotsOverride?: string;
  canonicalOverride?: string;
  injectStructuredData?: boolean;
  syncUrl?: boolean;
}

export interface CategorySeoUpdateOptions {
  products?: Product[];
  brands?: Brand[];
  lang?: Language;
  storeSettings?: StoreSettings;
  storeName?: string;
  logoUrl?: string;
  origin?: string;
  titleOverride?: string;
  descriptionOverride?: string;
  injectStructuredData?: boolean;
  syncUrl?: boolean;
}

export interface ProductSeoUpdateOptions {
  selectedVariantId?: string | null;
  selectedColor?: string | null;
  products?: Product[];
  categories?: Category[];
  brands?: Brand[];
  lang?: Language;
  storeSettings?: StoreSettings;
  storeName?: string;
  logoUrl?: string;
  origin?: string;
  titleOverride?: string;
  descriptionOverride?: string;
  injectStructuredData?: boolean;
  injectStandaloneProductJsonLd?: boolean;
  syncUrl?: boolean;
}

export interface ManagedSeoApplyOptions {
  lang?: Language;
  storeName?: string;
  structuredData?: Record<string, unknown> | null;
  clearStandaloneProductSchema?: boolean;
}

export interface ManagedSeoState {
  meta: RouteSeoMetadata;
  lang: Language;
  storeName: string;
  updatedAt: number;
}

export interface SeoMetaManagerOptions {
  targetDocument?: SeoMetaDocumentLike | null;
  defaultOrigin?: string;
  defaultStoreName?: string;
  defaultLogoUrl?: string;
}

const PRODUCT_OG_PROPERTY_KEYS = [
  'product:price:amount',
  'product:price:currency',
  'product:sale_price:amount',
  'product:sale_price:currency',
  'product:original_price:amount',
  'product:original_price:currency',
  'product:availability',
  'product:brand',
  'product:category',
  'product:condition',
  'product:retailer_item_id',
  'product:item_group_id',
] as const;

const BUSINESS_CONTACT_OG_KEYS = [
  'business:contact_data:locality',
  'business:contact_data:region',
  'business:contact_data:country_name',
  'business:contact_data:phone_number',
] as const;

/**
 * Strips stray HTML tags and collapses repeated whitespace cleanly for SEO meta values.
 */
export function normalizeSeoText(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes and constrains dynamic page titles while preserving brand attribution cleanly.
 */
export function optimizeSeoTitle(
  rawTitle: string,
  storeName: string = DEFAULT_STORE_NAME,
  maxLength: number = SEO_TITLE_MAX_LENGTH
): string {
  const cleanBrand = normalizeSeoText(storeName) || DEFAULT_STORE_NAME;
  const cleanTitle = normalizeSeoText(rawTitle);
  if (!cleanTitle) {
    return `${cleanBrand} | Online Tech Store Lebanon`;
  }
  if (cleanTitle.length <= maxLength) {
    return cleanTitle;
  }

  const brandSuffix = ` | ${cleanBrand}`;
  if (cleanTitle.endsWith(brandSuffix) && maxLength > brandSuffix.length + 12) {
    const subjectMax = maxLength - brandSuffix.length;
    const rawSubject = cleanTitle.slice(0, cleanTitle.length - brandSuffix.length).trim();
    const sliced = rawSubject.slice(0, subjectMax - 1);
    const lastSpace = sliced.lastIndexOf(' ');
    const compactSubject = (
      lastSpace >= Math.floor(sliced.length * 0.55) ? sliced.slice(0, lastSpace) : sliced
    ).replace(/[,:;.\-–—·|\s]+$/, '');
    return `${compactSubject}…${brandSuffix}`;
  }

  const sliced = cleanTitle.slice(0, Math.max(16, maxLength - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const compact = (
    lastSpace >= Math.floor(sliced.length * 0.6) ? sliced.slice(0, lastSpace) : sliced
  ).replace(/[,:;.\-–—·|\s]+$/, '');
  return `${compact}…`;
}

/**
 * Ensures dynamic meta descriptions are normalized, free of HTML markup, enriched when too short,
 * and trimmed cleanly on word boundaries within 120–160 characters.
 */
export function optimizeSeoDescription(
  rawDescription: string,
  fallbackSuffix: string = 'Official brand warranty & fast delivery across all Lebanon.',
  minLength: number = SEO_DESCRIPTION_MIN_LENGTH,
  maxLength: number = SEO_DESCRIPTION_MAX_LENGTH
): string {
  let clean = normalizeSeoText(rawDescription);
  const suffix = normalizeSeoText(fallbackSuffix);

  if (!clean) {
    clean = suffix;
  }

  if (clean.length < minLength && suffix && !clean.toLowerCase().includes(suffix.toLowerCase())) {
    const separator = /[.!?…]$/.test(clean) ? ' ' : '. ';
    clean = `${clean}${separator}${suffix}`;
  }

  return truncateMetaDescription(clean, maxLength);
}

/**
 * Resolves origin safely in both browser and headless SSR / Node test environments.
 */
export function resolveSeoOrigin(explicitOrigin?: string): string {
  if (explicitOrigin && explicitOrigin.trim()) {
    return explicitOrigin.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return DEFAULT_STORE_ORIGIN;
}

/**
 * Updates browser History with clean, crawler-indexable URLs for dynamic views, categories,
 * brands, and products while preserving active authentication/reset query tokens.
 */
export function syncDynamicNavigationHistory(
  params: {
    currentView: string;
    productId?: string | null;
    variantId?: string | null;
    color?: string | null;
    categorySlug?: string | null;
    brandName?: string | null;
    searchQuery?: string;
    collectionPreset?: ProductCollectionPreset;
    sharedWishlistId?: string | null;
    sharedWishlistItems?: string | null;
  },
  options?: {
    locationObj?: SeoLocationLike | null;
    historyObj?: SeoHistoryLike | null;
    replace?: boolean;
  }
): string | null {
  const loc =
    options?.locationObj !== undefined
      ? options.locationObj
      : typeof window !== 'undefined'
      ? window.location
      : null;
  const hist =
    options?.historyObj !== undefined
      ? options.historyObj
      : typeof window !== 'undefined'
      ? window.history
      : null;

  if (!loc || !hist) return null;

  // Never clobber security recovery, auth callback tokens, or active /admin deep links
  const currentSearch = loc.search || '';
  const currentPathLower = (loc.pathname || '/').toLowerCase();
  if (
    currentSearch.includes('reset_token=') ||
    currentSearch.includes('oobCode=') ||
    currentSearch.includes('mode=resetPassword')
  ) {
    return null;
  }
  if (
    params.currentView === 'admin' &&
    (currentPathLower.startsWith('/admin/') || /[?&]redirect=%2fadmin|[?&]redirect=\/admin/i.test(currentSearch))
  ) {
    return `${loc.pathname || '/admin'}${currentSearch}`;
  }

  const nextUrl = buildDynamicNavigationPath({
    currentView: params.currentView,
    productId: params.productId,
    variantId: params.variantId,
    color: params.color,
    categorySlug: params.categorySlug,
    brandName: params.brandName,
    searchQuery: params.searchQuery,
    collectionPreset: params.collectionPreset,
    sharedWishlistId: params.sharedWishlistId,
    sharedWishlistItems: params.sharedWishlistItems,
    includeDetailQueryParams: params.currentView === 'product-detail',
  });

  const currentFull = `${loc.pathname || '/'}${loc.search || ''}`;
  if (currentFull === nextUrl && !(loc.hash && loc.hash.startsWith('#/'))) {
    return nextUrl;
  }

  try {
    if (options?.replace) {
      hist.replaceState({ view: params.currentView }, '', nextUrl);
    } else {
      hist.pushState({ view: params.currentView }, '', nextUrl);
    }
    return nextUrl;
  } catch {
    return null;
  }
}

/**
 * Framework-agnostic SEO Meta Tag Manager controlling page title, meta descriptions,
 * canonical URLs, robots directives, OpenGraph/Twitter tags, and JSON-LD structured data
 * across dynamic navigation views, product categories, and active product pages.
 */
export class SeoMetaManager {
  private readonly explicitDocument?: SeoMetaDocumentLike | null;
  private readonly defaultOrigin: string;
  private readonly defaultStoreName: string;
  private readonly defaultLogoUrl: string;
  private currentState: ManagedSeoState | null = null;

  constructor(options: SeoMetaManagerOptions = {}) {
    this.explicitDocument = options.targetDocument;
    this.defaultOrigin = (options.defaultOrigin || DEFAULT_STORE_ORIGIN).replace(/\/+$/, '');
    this.defaultStoreName = options.defaultStoreName || DEFAULT_STORE_NAME;
    this.defaultLogoUrl = options.defaultLogoUrl || DEFAULT_STORE_LOGO;
  }

  private resolveDocument(): SeoMetaDocumentLike | null {
    if (this.explicitDocument !== undefined) {
      return this.explicitDocument;
    }
    if (typeof document !== 'undefined') {
      return document as unknown as SeoMetaDocumentLike;
    }
    return null;
  }

  private setMetaTag(
    doc: SeoMetaDocumentLike,
    attr: 'name' | 'property' | 'http-equiv',
    key: string,
    content: string
  ): void {
    if (!doc.head) return;
    let element = doc.querySelector(`meta[${attr}="${key}"]`);
    if (!element) {
      element = doc.createElement('meta');
      element.setAttribute(attr, key);
      doc.head.appendChild(element);
    }
    element.setAttribute('content', content);
  }

  private removeMetaTag(
    doc: SeoMetaDocumentLike,
    attr: 'name' | 'property' | 'http-equiv',
    key: string
  ): void {
    const element = doc.querySelector(`meta[${attr}="${key}"]`);
    if (element) {
      element.remove();
    }
  }

  private setCanonicalLink(doc: SeoMetaDocumentLike, href: string): void {
    if (!doc.head) return;
    let link = doc.querySelector('link[rel="canonical"]');
    if (!link) {
      link = doc.createElement('link');
      link.setAttribute('rel', 'canonical');
      doc.head.appendChild(link);
    }
    link.setAttribute('href', href);
  }

  private setStructuredDataScript(
    doc: SeoMetaDocumentLike,
    payload: Record<string, unknown>
  ): void {
    if (!doc.head) return;
    let scriptTag = doc.getElementById(SEO_STRUCTURED_DATA_SCRIPT_ID);
    if (!scriptTag) {
      scriptTag = doc.createElement('script');
      scriptTag.id = SEO_STRUCTURED_DATA_SCRIPT_ID;
      scriptTag.setAttribute('id', SEO_STRUCTURED_DATA_SCRIPT_ID);
      scriptTag.type = 'application/ld+json';
      scriptTag.setAttribute('type', 'application/ld+json');
      doc.head.appendChild(scriptTag);
    }
    scriptTag.textContent = serializeJsonLdSafe(payload);
  }

  /**
   * Applies a computed `RouteSeoMetadata` object and optional Schema.org JSON-LD graph
   * cleanly to the DOM without creating duplicate meta or canonical tags.
   */
  public applyMetadata(
    seo: RouteSeoMetadata,
    options: ManagedSeoApplyOptions = {}
  ): ManagedSeoState {
    const lang: Language = options.lang === 'ar' ? 'ar' : 'en';
    const storeName = normalizeSeoText(options.storeName) || this.defaultStoreName;
    const normalizedMeta: RouteSeoMetadata = {
      ...seo,
      pageTitle: normalizeSeoText(seo.pageTitle) || `${storeName} | Online Tech Store Lebanon`,
      metaDescription: optimizeSeoDescription(seo.metaDescription),
    };

    const doc = this.resolveDocument();
    if (doc) {
      if (doc.documentElement) {
        doc.documentElement.lang = lang;
        doc.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
        doc.documentElement.setAttribute?.('lang', lang);
        doc.documentElement.setAttribute?.('dir', lang === 'ar' ? 'rtl' : 'ltr');
      }

      doc.title = normalizedMeta.pageTitle;

      this.setMetaTag(doc, 'http-equiv', 'content-language', lang);
      this.setMetaTag(doc, 'name', 'robots', normalizedMeta.robots);
      this.setMetaTag(doc, 'name', 'description', normalizedMeta.metaDescription);

      const primaryLocale = normalizedMeta.ogLocale || (lang === 'ar' ? 'ar_LB' : 'en_US');
      const alternateLocale =
        normalizedMeta.ogAlternateLocale || (primaryLocale === 'ar_LB' ? 'en_US' : 'ar_LB');

      this.setMetaTag(doc, 'property', 'og:title', normalizedMeta.pageTitle);
      this.setMetaTag(doc, 'property', 'og:description', normalizedMeta.metaDescription);
      this.setMetaTag(doc, 'property', 'og:locale', primaryLocale);
      this.setMetaTag(doc, 'property', 'og:locale:alternate', alternateLocale);
      this.setMetaTag(doc, 'property', 'og:type', normalizedMeta.ogType);
      this.setMetaTag(doc, 'property', 'og:url', normalizedMeta.canonicalUrl);
      this.setMetaTag(doc, 'property', 'og:image', normalizedMeta.ogImage);
      this.setMetaTag(doc, 'property', 'og:image:alt', normalizedMeta.ogImageAlt);
      this.setMetaTag(doc, 'property', 'og:site_name', storeName);

      if (normalizedMeta.ogImage.startsWith('https://')) {
        this.setMetaTag(doc, 'property', 'og:image:secure_url', normalizedMeta.ogImage);
      } else {
        this.removeMetaTag(doc, 'property', 'og:image:secure_url');
      }

      if (normalizedMeta.ogImageType) {
        this.setMetaTag(doc, 'property', 'og:image:type', normalizedMeta.ogImageType);
      } else {
        this.removeMetaTag(doc, 'property', 'og:image:type');
      }

      if (normalizedMeta.ogImageWidth && normalizedMeta.ogImageHeight) {
        this.setMetaTag(doc, 'property', 'og:image:width', normalizedMeta.ogImageWidth);
        this.setMetaTag(doc, 'property', 'og:image:height', normalizedMeta.ogImageHeight);
      } else {
        this.removeMetaTag(doc, 'property', 'og:image:width');
        this.removeMetaTag(doc, 'property', 'og:image:height');
      }

      if (normalizedMeta.ogSeeAlso) {
        this.setMetaTag(doc, 'property', 'og:see_also', normalizedMeta.ogSeeAlso);
      } else {
        this.removeMetaTag(doc, 'property', 'og:see_also');
      }

      if (normalizedMeta.businessContact) {
        this.setMetaTag(
          doc,
          'property',
          'business:contact_data:locality',
          normalizedMeta.businessContact.locality
        );
        this.setMetaTag(
          doc,
          'property',
          'business:contact_data:region',
          normalizedMeta.businessContact.region
        );
        this.setMetaTag(
          doc,
          'property',
          'business:contact_data:country_name',
          normalizedMeta.businessContact.countryName
        );
        this.setMetaTag(
          doc,
          'property',
          'business:contact_data:phone_number',
          normalizedMeta.businessContact.phoneNumber
        );
      } else {
        for (const key of BUSINESS_CONTACT_OG_KEYS) {
          this.removeMetaTag(doc, 'property', key);
        }
      }

      this.setMetaTag(
        doc,
        'name',
        'twitter:card',
        normalizedMeta.twitterCard || 'summary_large_image'
      );
      this.setMetaTag(doc, 'name', 'twitter:site', normalizedMeta.twitterSite || '@ONAlAAStore');
      this.setMetaTag(
        doc,
        'name',
        'twitter:creator',
        normalizedMeta.twitterCreator || '@ONAlAAStore'
      );
      this.setMetaTag(doc, 'name', 'twitter:url', normalizedMeta.canonicalUrl);
      this.setMetaTag(doc, 'name', 'twitter:title', normalizedMeta.pageTitle);
      this.setMetaTag(doc, 'name', 'twitter:description', normalizedMeta.metaDescription);
      this.setMetaTag(doc, 'name', 'twitter:image', normalizedMeta.ogImage);
      this.setMetaTag(doc, 'name', 'twitter:image:alt', normalizedMeta.ogImageAlt);

      if (normalizedMeta.twitterLabels?.[0]) {
        this.setMetaTag(doc, 'name', 'twitter:label1', normalizedMeta.twitterLabels[0].label);
        this.setMetaTag(doc, 'name', 'twitter:data1', normalizedMeta.twitterLabels[0].data);
      } else {
        this.removeMetaTag(doc, 'name', 'twitter:label1');
        this.removeMetaTag(doc, 'name', 'twitter:data1');
      }

      if (normalizedMeta.twitterLabels?.[1]) {
        this.setMetaTag(doc, 'name', 'twitter:label2', normalizedMeta.twitterLabels[1].label);
        this.setMetaTag(doc, 'name', 'twitter:data2', normalizedMeta.twitterLabels[1].data);
      } else {
        this.removeMetaTag(doc, 'name', 'twitter:label2');
        this.removeMetaTag(doc, 'name', 'twitter:data2');
      }

      if (normalizedMeta.ogType === 'product' && normalizedMeta.productMeta) {
        const pm = normalizedMeta.productMeta;
        this.setMetaTag(doc, 'property', 'product:price:amount', pm.priceAmount);
        this.setMetaTag(doc, 'property', 'product:price:currency', pm.priceCurrency);
        if (pm.salePriceAmount && pm.salePriceCurrency) {
          this.setMetaTag(doc, 'property', 'product:sale_price:amount', pm.salePriceAmount);
          this.setMetaTag(doc, 'property', 'product:sale_price:currency', pm.salePriceCurrency);
        } else {
          this.removeMetaTag(doc, 'property', 'product:sale_price:amount');
          this.removeMetaTag(doc, 'property', 'product:sale_price:currency');
        }
        if (pm.originalPriceAmount && pm.originalPriceCurrency) {
          this.setMetaTag(doc, 'property', 'product:original_price:amount', pm.originalPriceAmount);
          this.setMetaTag(doc, 'property', 'product:original_price:currency', pm.originalPriceCurrency);
        } else {
          this.removeMetaTag(doc, 'property', 'product:original_price:amount');
          this.removeMetaTag(doc, 'property', 'product:original_price:currency');
        }
        this.setMetaTag(doc, 'property', 'product:availability', pm.availability);
        this.setMetaTag(doc, 'property', 'product:brand', pm.brand);
        this.setMetaTag(doc, 'property', 'product:category', pm.category);
        this.setMetaTag(doc, 'property', 'product:condition', pm.condition);
        if (pm.sku) {
          this.setMetaTag(doc, 'property', 'product:retailer_item_id', pm.sku);
        } else {
          this.removeMetaTag(doc, 'property', 'product:retailer_item_id');
        }
        if (pm.itemGroupId) {
          this.setMetaTag(doc, 'property', 'product:item_group_id', pm.itemGroupId);
        } else {
          this.removeMetaTag(doc, 'property', 'product:item_group_id');
        }
      } else {
        for (const key of PRODUCT_OG_PROPERTY_KEYS) {
          this.removeMetaTag(doc, 'property', key);
        }
      }

      this.setCanonicalLink(doc, normalizedMeta.canonicalUrl);

      if (options.clearStandaloneProductSchema ?? normalizedMeta.ogType !== 'product') {
        removeProductJsonLdSchema(doc as unknown as Document);
        removeProductJsonLdSchema(doc as unknown as Document, PRODUCT_BREADCRUMB_JSONLD_SCRIPT_ID);
      }

      if (options.structuredData) {
        this.setStructuredDataScript(doc, options.structuredData);
      }
    }

    this.currentState = {
      meta: normalizedMeta,
      lang,
      storeName,
      updatedAt: Date.now(),
    };
    return this.currentState;
  }

  /**
   * Dynamically resolves and applies SEO metadata + structured JSON-LD for any storefront
   * navigation view, category filter, brand filter, search query, or active product detail.
   */
  public updateForRoute(input: SeoRouteUpdateInput): ManagedSeoState {
    const lang: Language = input.lang === 'ar' ? 'ar' : 'en';
    const origin = resolveSeoOrigin(input.origin || this.defaultOrigin);
    const storeSettings = input.storeSettings || INITIAL_STORE_SETTINGS;
    const storeName =
      normalizeSeoText(input.storeName || storeSettings.storeName) || this.defaultStoreName;
    const logoUrl = resolveStoreLogoUrl(input.logoUrl || storeSettings.logoUrl || this.defaultLogoUrl);
    const products = input.products || [];
    const categories = input.categories || [];
    const brands = input.brands || [];

    const activeProduct =
      input.activeProduct ||
      (input.selectedProductId
        ? products.find((p) => p.id === input.selectedProductId)
        : undefined);

    const activeCategory =
      input.activeCategory ||
      (input.selectedCategorySlug
        ? categories.find(
            (c) => c.slug.toLowerCase() === input.selectedCategorySlug!.trim().toLowerCase()
          )
        : undefined);

    const baseSeo = buildRouteSeoMetadata({
      currentView: input.currentView,
      activeProduct,
      selectedVariantId: input.selectedVariantId,
      selectedColor: input.selectedColor,
      activeCategory,
      selectedCategorySlug: input.selectedCategorySlug,
      selectedBrandName: input.selectedBrandName,
      productCollectionPreset: input.productCollectionPreset,
      searchQuery: input.searchQuery,
      products,
      categories,
      brands,
      lang,
      storeName,
      logoUrl,
      origin,
      pathname:
        input.pathname ||
        buildDynamicNavigationPath({
          currentView: input.currentView,
          productId: activeProduct?.id || input.selectedProductId,
          categorySlug: activeCategory?.slug || input.selectedCategorySlug,
          brandName: input.selectedBrandName,
          searchQuery: input.searchQuery,
          collectionPreset: input.productCollectionPreset,
          sharedWishlistId: input.sharedWishlistId,
          sharedWishlistItems: input.sharedWishlistItems,
        }),
    });

    const finalSeo: RouteSeoMetadata = {
      ...baseSeo,
      ...(input.titleOverride?.trim()
        ? { pageTitle: optimizeSeoTitle(input.titleOverride, storeName) }
        : {}),
      ...(input.descriptionOverride?.trim()
        ? {
            metaDescription: optimizeSeoDescription(
              input.descriptionOverride,
              lang === 'ar'
                ? `متوفر في ${storeName} مع كفالة وتوصيل لجميع مناطق لبنان.`
                : `Available at ${storeName} with official warranty & Lebanon delivery.`
            ),
          }
        : {}),
      ...(input.robotsOverride?.trim() ? { robots: input.robotsOverride.trim() } : {}),
      ...(input.canonicalOverride?.trim() ? { canonicalUrl: input.canonicalOverride.trim() } : {}),
    };

    const structuredData =
      input.injectStructuredData !== false
        ? buildStructuredDataGraph({
            currentView: input.currentView,
            activeProduct,
            selectedVariantId: input.selectedVariantId,
            selectedColor: input.selectedColor,
            products,
            categories,
            activeCategory,
            selectedBrandName: input.selectedBrandName,
            lang,
            storeSettings,
            origin,
            metaDescription: finalSeo.metaDescription,
            canonicalUrl: finalSeo.canonicalUrl,
            logoUrl,
          })
        : null;

    if (input.syncUrl) {
      syncDynamicNavigationHistory({
        currentView: input.currentView,
        productId: activeProduct?.id || input.selectedProductId,
        variantId: input.selectedVariantId,
        color: input.selectedColor,
        categorySlug: activeCategory?.slug || input.selectedCategorySlug,
        brandName: input.selectedBrandName,
        searchQuery: input.searchQuery,
        collectionPreset: input.productCollectionPreset,
        sharedWishlistId: input.sharedWishlistId,
        sharedWishlistItems: input.sharedWishlistItems,
      });
    }

    return this.applyMetadata(finalSeo, {
      lang,
      storeName,
      structuredData,
      clearStandaloneProductSchema: input.currentView !== 'product-detail',
    });
  }

  /**
   * Dynamically updates title, description, canonical URL, OpenGraph, and JSON-LD
   * when switching to or browsing a specific product category.
   */
  public updateForCategory(
    category: Category,
    options: CategorySeoUpdateOptions = {}
  ): ManagedSeoState {
    return this.updateForRoute({
      currentView: 'products',
      activeCategory: category,
      selectedCategorySlug: category.slug,
      products: options.products || [],
      categories: [category],
      brands: options.brands || [],
      lang: options.lang || 'en',
      storeSettings: options.storeSettings,
      storeName: options.storeName,
      logoUrl: options.logoUrl,
      origin: options.origin,
      titleOverride: options.titleOverride,
      descriptionOverride: options.descriptionOverride,
      injectStructuredData: options.injectStructuredData,
      syncUrl: options.syncUrl,
    });
  }

  /**
   * Dynamically updates title, description, product:* OpenGraph tags, canonical URL,
   * and optional standalone Product JSON-LD markup for the active product (and variant/color).
   */
  public updateForProduct(
    product: Product,
    options: ProductSeoUpdateOptions = {}
  ): ManagedSeoState {
    const state = this.updateForRoute({
      currentView: 'product-detail',
      activeProduct: product,
      selectedProductId: product.id,
      selectedVariantId: options.selectedVariantId,
      selectedColor: options.selectedColor,
      products: options.products && options.products.length > 0 ? options.products : [product],
      categories: options.categories || [],
      brands: options.brands || [],
      lang: options.lang || 'en',
      storeSettings: options.storeSettings,
      storeName: options.storeName,
      logoUrl: options.logoUrl,
      origin: options.origin,
      titleOverride: options.titleOverride,
      descriptionOverride: options.descriptionOverride,
      injectStructuredData: options.injectStructuredData,
      syncUrl: options.syncUrl,
    });

    const doc = this.resolveDocument();
    if (options.injectStandaloneProductJsonLd && doc) {
      injectProductJsonLdSchema(product, {
        origin: resolveSeoOrigin(options.origin || this.defaultOrigin),
        storeName: state.storeName,
        lang: state.lang,
        selectedVariantId: options.selectedVariantId,
        selectedColor: options.selectedColor,
        targetDocument: doc as unknown as Document,
      });
    }

    return state;
  }

  /**
   * Updates only the active page title (and synchronizes `og:title` and `twitter:title`)
   * without altering unrelated metadata.
   */
  public updateTitle(
    title: string,
    options?: { storeName?: string; maxLength?: number }
  ): string {
    const storeName = options?.storeName || this.currentState?.storeName || this.defaultStoreName;
    const optimizedTitle = optimizeSeoTitle(
      title,
      storeName,
      options?.maxLength ?? SEO_TITLE_MAX_LENGTH
    );

    const doc = this.resolveDocument();
    if (doc) {
      doc.title = optimizedTitle;
      this.setMetaTag(doc, 'property', 'og:title', optimizedTitle);
      this.setMetaTag(doc, 'name', 'twitter:title', optimizedTitle);
    }

    if (this.currentState) {
      this.currentState = {
        ...this.currentState,
        meta: {
          ...this.currentState.meta,
          pageTitle: optimizedTitle,
        },
        updatedAt: Date.now(),
      };
    }
    return optimizedTitle;
  }

  /**
   * Updates only the active meta description (and synchronizes `og:description` and `twitter:description`)
   * while ensuring SEO length optimization (120–160 chars).
   */
  public updateDescription(
    description: string,
    options?: { fallbackSuffix?: string; minLength?: number; maxLength?: number }
  ): string {
    const optimizedDesc = optimizeSeoDescription(
      description,
      options?.fallbackSuffix,
      options?.minLength ?? SEO_DESCRIPTION_MIN_LENGTH,
      options?.maxLength ?? SEO_DESCRIPTION_MAX_LENGTH
    );

    const doc = this.resolveDocument();
    if (doc) {
      this.setMetaTag(doc, 'name', 'description', optimizedDesc);
      this.setMetaTag(doc, 'property', 'og:description', optimizedDesc);
      this.setMetaTag(doc, 'name', 'twitter:description', optimizedDesc);
    }

    if (this.currentState) {
      this.currentState = {
        ...this.currentState,
        meta: {
          ...this.currentState.meta,
          metaDescription: optimizedDesc,
        },
        updatedAt: Date.now(),
      };
    }
    return optimizedDesc;
  }

  /**
   * Resets document meta tags cleanly back to default store homepage SEO metadata.
   */
  public reset(options?: {
    lang?: Language;
    products?: Product[];
    categories?: Category[];
    brands?: Brand[];
    storeSettings?: StoreSettings;
    origin?: string;
  }): ManagedSeoState {
    return this.updateForRoute({
      currentView: 'home',
      lang: options?.lang || this.currentState?.lang || 'en',
      products: options?.products || [],
      categories: options?.categories || [],
      brands: options?.brands || [],
      storeSettings: options?.storeSettings,
      origin: options?.origin,
    });
  }

  public getCurrentState(): ManagedSeoState | null {
    return this.currentState;
  }
}

export function createSeoMetaManager(options: SeoMetaManagerOptions = {}): SeoMetaManager {
  return new SeoMetaManager(options);
}

/**
 * Shared storefront singleton meta tag manager instance.
 */
export const seoMetaManager = createSeoMetaManager();
