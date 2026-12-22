import { Category, Language, Product } from '../types';
import {
  buildProductBreadcrumbSchema,
  buildProductSchema,
  ProductSchemaBuildOptions,
} from './seoSchemaHelpers';

export const PRODUCT_JSONLD_SCRIPT_ID = 'product-json-ld-schema';
export const PRODUCT_BREADCRUMB_JSONLD_SCRIPT_ID = 'product-breadcrumb-json-ld-schema';

export interface ProductJsonLdInjectOptions {
  origin?: string;
  storeName?: string;
  lang?: Language;
  fallbackImage?: string;
  categories?: readonly Category[];
  activeCategory?: Category;
  selectedVariantId?: string | null;
  selectedColor?: string | null;
  scriptId?: string;
  targetDocument?: Document | null;
}

export interface ProductJsonLdDocument extends Record<string, unknown> {
  '@context': 'https://schema.org';
  '@type': 'Product';
}

export interface ProductBreadcrumbJsonLdDocument extends Record<string, unknown> {
  '@context': 'https://schema.org';
  '@type': 'BreadcrumbList';
}

/**
 * Resolves the canonical site origin cleanly in both browser and SSR contexts.
 */
function resolveInjectorOrigin(explicitOrigin?: string): string {
  if (explicitOrigin && explicitOrigin.trim()) {
    return explicitOrigin.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://onalaastore.com';
}

/**
 * Escapes closing HTML script tags inside serialized JSON-LD payloads to prevent XSS injection.
 */
export function serializeJsonLdSafe(payload: Record<string, unknown>): string {
  return JSON.stringify(payload).replace(/<\//g, '<\\/');
}

/**
 * Generates a standalone Schema.org `Product` JSON-LD payload optimized for Google Search
 * Rich Results (merchant listing, price/currency, stock availability, SKU/MPN/GTIN, shipping,
 * return policy, specifications, reviews, aggregate rating, and variant/color selection).
 */
export function buildProductJsonLdMarkup(
  product: Product,
  options: ProductJsonLdInjectOptions = {}
): ProductJsonLdDocument {
  const origin = resolveInjectorOrigin(options.origin);
  const storeName = (options.storeName || 'ON ALAA STORE').trim();
  const lang: Language = options.lang === 'ar' ? 'ar' : 'en';
  const defaultOgFallback = `${origin}/api/seo/og-image/${encodeURIComponent(product.id)}`;

  const schemaOptions: ProductSchemaBuildOptions = {
    origin,
    storeName,
    lang,
    fallbackImage: options.fallbackImage || defaultOgFallback,
    selectedVariantId: options.selectedVariantId ?? null,
    selectedColor: options.selectedColor ?? null,
  };

  const productNode = buildProductSchema(product, schemaOptions);

  // Guarantee Google Rich Results always sees a valid absolute image URL
  if (!Array.isArray(productNode.image) || productNode.image.length === 0) {
    productNode.image = [options.fallbackImage || defaultOgFallback];
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    ...productNode,
  };
}

/**
 * Safely removes the dynamically injected product JSON-LD `<script>` tag when leaving
 * the product detail view or during SSR cleanup.
 */
export function removeProductJsonLdSchema(
  targetDocument?: Document | null,
  scriptId: string = PRODUCT_JSONLD_SCRIPT_ID
): boolean {
  const doc =
    targetDocument !== undefined
      ? targetDocument
      : typeof document !== 'undefined'
      ? document
      : null;
  if (!doc) return false;

  const existing = doc.getElementById(scriptId);
  if (existing) {
    existing.remove();
    return true;
  }
  return false;
}

/**
 * Dynamically creates or updates a `<script type="application/ld+json">` tag inside
 * `document.head` containing live Schema.org `Product` structured data for the active
 * product, variant, color, price, and inventory state.
 *
 * Returns a cleanup callback that removes the injected script when unmounted.
 */
export function injectProductJsonLdSchema(
  product: Product | null | undefined,
  options: ProductJsonLdInjectOptions = {}
): () => void {
  const doc =
    options.targetDocument !== undefined
      ? options.targetDocument
      : typeof document !== 'undefined'
      ? document
      : null;
  const scriptId = options.scriptId || PRODUCT_JSONLD_SCRIPT_ID;

  if (!doc || !doc.head || !product || !product.id) {
    removeProductJsonLdSchema(doc, scriptId);
    return () => {};
  }

  const jsonLdPayload = buildProductJsonLdMarkup(product, options);
  const serialized = serializeJsonLdSafe(jsonLdPayload);

  let scriptEl = doc.getElementById(scriptId) as HTMLScriptElement | null;
  if (!scriptEl) {
    scriptEl = doc.createElement('script');
    scriptEl.id = scriptId;
    scriptEl.type = 'application/ld+json';
    doc.head.appendChild(scriptEl);
  } else if (scriptEl.type !== 'application/ld+json') {
    scriptEl.type = 'application/ld+json';
  }

  scriptEl.setAttribute('data-product-id', product.id);
  if (options.selectedVariantId) {
    scriptEl.setAttribute('data-variant-id', options.selectedVariantId);
  } else {
    scriptEl.removeAttribute('data-variant-id');
  }
  if (options.selectedColor) {
    scriptEl.setAttribute('data-color', options.selectedColor);
  } else {
    scriptEl.removeAttribute('data-color');
  }
  scriptEl.textContent = serialized;

  return () => {
    const activeEl = doc.getElementById(scriptId);
    if (activeEl && activeEl.getAttribute('data-product-id') === product.id) {
      activeEl.remove();
    }
  };
}

/**
 * Generates a standalone Schema.org `BreadcrumbList` JSON-LD payload for Google Lebanon
 * rich breadcrumb snippets on product detail pages. Shares the exact `@id` with the
 * page `@graph` node so search engines unify them without duplicate entities.
 */
export function buildProductBreadcrumbJsonLdMarkup(
  product: Product,
  options: ProductJsonLdInjectOptions = {}
): ProductBreadcrumbJsonLdDocument {
  const origin = resolveInjectorOrigin(options.origin);
  const storeName = (options.storeName || 'ON ALAA STORE').trim();
  const lang: Language = options.lang === 'ar' ? 'ar' : 'en';

  const breadcrumbNode = buildProductBreadcrumbSchema(product, {
    origin,
    storeName,
    lang,
    categories: options.categories,
    activeCategory: options.activeCategory,
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    ...breadcrumbNode,
  };
}

/**
 * Dynamically creates or updates a `<script id="product-breadcrumb-json-ld-schema" type="application/ld+json">`
 * tag in `document.head` with the active product's localized `BreadcrumbList` hierarchy.
 */
export function injectProductBreadcrumbJsonLdSchema(
  product: Product | null | undefined,
  options: ProductJsonLdInjectOptions = {}
): () => void {
  const doc =
    options.targetDocument !== undefined
      ? options.targetDocument
      : typeof document !== 'undefined'
      ? document
      : null;
  const scriptId = options.scriptId || PRODUCT_BREADCRUMB_JSONLD_SCRIPT_ID;

  if (!doc || !doc.head || !product || !product.id) {
    removeProductJsonLdSchema(doc, scriptId);
    return () => {};
  }

  const payload = buildProductBreadcrumbJsonLdMarkup(product, options);
  const serialized = serializeJsonLdSafe(payload);

  let scriptEl = doc.getElementById(scriptId) as HTMLScriptElement | null;
  if (!scriptEl) {
    scriptEl = doc.createElement('script');
    scriptEl.id = scriptId;
    scriptEl.type = 'application/ld+json';
    doc.head.appendChild(scriptEl);
  } else if (scriptEl.type !== 'application/ld+json') {
    scriptEl.type = 'application/ld+json';
  }

  scriptEl.setAttribute('data-product-id', product.id);
  scriptEl.textContent = serialized;

  return () => {
    const activeEl = doc.getElementById(scriptId);
    if (activeEl && activeEl.getAttribute('data-product-id') === product.id) {
      activeEl.remove();
    }
  };
}
