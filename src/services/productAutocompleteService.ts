import { getIsOnline } from '../firebase';
import { INITIAL_PRODUCTS } from '../data/initialData';
import { Brand, Category, Product } from '../types';
import { isFirestoreInQuotaCooldown } from '../utils/firestoreQuotaHelpers';
import { SearchFilterMode } from '../utils/globalSearchHelpers';
import {
  AutocompleteSearchResult,
  buildAutocompleteCacheKey,
  createAutocompleteQueryCache,
  DEFAULT_AUTOCOMPLETE_MAX_BRANDS,
  DEFAULT_AUTOCOMPLETE_MAX_CATEGORIES,
  DEFAULT_AUTOCOMPLETE_MAX_RESULTS,
  mergeAndRankAutocompleteProducts,
  mergeProductPoolsForAutocomplete,
} from '../utils/productAutocompleteHelpers';
import { normalizeSearchTerm } from '../utils/searchSuggestions';
import { storefrontCache } from '../utils/storefrontCacheHelpers';
import {
  fetchServerCatalogOverlay,
  fetchStorefrontProducts,
  getCachedServerCatalogOverlay,
} from './productFirestoreService';
import { mergeCatalogProducts } from '../utils/catalogMergeHelpers';

const autocompleteQueryCache = createAutocompleteQueryCache();

export interface FetchProductAutocompleteParams {
  query: string;
  filterMode?: SearchFilterMode;
  categorySlug?: string;
  categories?: Category[];
  brands?: Brand[];
  localProducts?: Product[];
  maxResults?: number;
  maxCategories?: number;
  maxBrands?: number;
  forceLive?: boolean;
  signal?: AbortSignal;
}

export function invalidateProductAutocompleteCache(): void {
  autocompleteQueryCache.clear();
}

async function fetchLiveProductsPool(forceLive: boolean = false): Promise<{
  products: Product[];
  fromFirestore: boolean;
  isQuotaLimited: boolean;
  isOfflineFallback: boolean;
}> {
  const cachedEntry = storefrontCache.readEntry<Product[]>('products');
  const cachedOverlay = getCachedServerCatalogOverlay();
  const baseFallback =
    cachedEntry && Array.isArray(cachedEntry.data) && cachedEntry.data.length > 0
      ? cachedEntry.data
      : INITIAL_PRODUCTS;
  const fallbackPool = mergeCatalogProducts({
    cloudProducts: [],
    serverRecords: cachedOverlay.records,
    initialProducts: baseFallback,
    deletedIds: cachedOverlay.deletedIds,
  });

  // Reuse fresh storefront catalog cache + server overlay without firing redundant Firestore queries
  if (!forceLive && cachedEntry?.isFresh && Array.isArray(cachedEntry.data) && cachedEntry.data.length > 0) {
    const overlay = cachedOverlay.loaded ? cachedOverlay : await fetchServerCatalogOverlay();
    const mergedCached = mergeCatalogProducts({
      cloudProducts: [],
      serverRecords: overlay.records,
      initialProducts: cachedEntry.data,
      deletedIds: overlay.deletedIds,
    });
    return {
      products: mergedCached,
      fromFirestore: false,
      isQuotaLimited: isFirestoreInQuotaCooldown(),
      isOfflineFallback: false,
    };
  }

  if (isFirestoreInQuotaCooldown()) {
    const overlay = await fetchServerCatalogOverlay();
    const mergedOffline = mergeCatalogProducts({
      cloudProducts: [],
      serverRecords: overlay.records,
      initialProducts: baseFallback,
      deletedIds: overlay.deletedIds,
    });
    return {
      products: mergedOffline,
      fromFirestore: false,
      isQuotaLimited: true,
      isOfflineFallback: false,
    };
  }

  if (!getIsOnline()) {
    return {
      products: fallbackPool,
      fromFirestore: false,
      isQuotaLimited: false,
      isOfflineFallback: true,
    };
  }

  const storefrontResult = await fetchStorefrontProducts({
    forceRefresh: forceLive,
    fallbackProducts: fallbackPool,
  });

  const mergedCatalog = mergeProductPoolsForAutocomplete(storefrontResult.products, fallbackPool);

  return {
    products: mergedCatalog,
    fromFirestore: !storefrontResult.fromCache,
    isQuotaLimited: isFirestoreInQuotaCooldown(),
    isOfflineFallback: storefrontResult.fromCache && !isFirestoreInQuotaCooldown(),
  };
}

/**
 * Fetches real-time auto-complete product matches using the shared cached/deduplicated
 * storefront product pool, seamlessly merging live cloud records with local storefront products
 * and returning a compact ranked list with resolved thumbnails.
 */
export async function fetchProductAutocompleteMatches({
  query: searchText,
  filterMode = 'all',
  categorySlug = 'all',
  categories = [],
  brands = [],
  localProducts = [],
  maxResults = DEFAULT_AUTOCOMPLETE_MAX_RESULTS,
  maxCategories = DEFAULT_AUTOCOMPLETE_MAX_CATEGORIES,
  maxBrands = DEFAULT_AUTOCOMPLETE_MAX_BRANDS,
  forceLive = false,
  signal,
}: FetchProductAutocompleteParams): Promise<AutocompleteSearchResult> {
  const normalizedQuery = normalizeSearchTerm(searchText);
  const now = Date.now();

  if (!normalizedQuery) {
    return {
      query: searchText,
      normalizedQuery: '',
      suggestions: [],
      totalMatchedCount: 0,
      categorySuggestions: [],
      totalCategoryMatchCount: 0,
      brandSuggestions: [],
      totalBrandMatchCount: 0,
      source: 'cache',
      fromCache: true,
      isQuotaLimited: isFirestoreInQuotaCooldown(),
      isOfflineFallback: false,
      fetchedAt: now,
    };
  }

  const cacheKey = buildAutocompleteCacheKey(searchText, filterMode, categorySlug);
  if (!forceLive) {
    const cachedHit = autocompleteQueryCache.get(cacheKey);
    if (cachedHit) {
      return {
        ...cachedHit,
        query: searchText,
        fromCache: true,
      };
    }
  }

  const cloudSync = await fetchLiveProductsPool(forceLive);
  if (signal?.aborted) {
    throw new DOMException('Autocomplete search aborted', 'AbortError');
  }

  const ranked = mergeAndRankAutocompleteProducts({
    cloudProducts: cloudSync.products,
    localProducts,
    query: searchText,
    filterMode,
    categories,
    brands,
    categorySlug,
    maxResults,
    maxCategories,
    maxBrands,
  });

  const result: AutocompleteSearchResult = {
    query: searchText,
    normalizedQuery,
    suggestions: ranked.suggestions,
    totalMatchedCount: ranked.totalMatchedCount,
    categorySuggestions: ranked.categorySuggestions,
    totalCategoryMatchCount: ranked.totalCategoryMatchCount,
    brandSuggestions: ranked.brandSuggestions,
    totalBrandMatchCount: ranked.totalBrandMatchCount,
    source: cloudSync.fromFirestore ? 'firestore' : 'cache',
    fromCache: !cloudSync.fromFirestore,
    isQuotaLimited: cloudSync.isQuotaLimited,
    isOfflineFallback: cloudSync.isOfflineFallback,
    fetchedAt: Date.now(),
  };

  autocompleteQueryCache.set(cacheKey, result);
  return result;
}
