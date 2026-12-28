import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSharedWishlistUrl,
  buildWishlistNativeShareData,
  buildWishlistShareMessage,
  buildWishlistSocialShareUrls,
  buildWishlistWhatsAppShareUrl,
  computeWishlistPriceBounds,
  copyTextToClipboard,
  extractWishlistBrands,
  filterAndSortWishlistProducts,
  generateWishlistShareId,
  getWishlistButtonCopy,
  hasActiveWishlistOrganizers,
  isValidWishlistShareId,
  mergeImportedWishlistIds,
  parseSharedWishlistLocation,
  parseStoredWishlistIds,
  sanitizeSharedProductIds,
  toggleWishlistProductId,
  WishlistOrganizeOptions,
} from './wishlistHelpers';
import { Product } from '../types';

function makeProduct(overrides: Partial<Product> & Pick<Product, 'id' | 'name' | 'brand' | 'price'>): Product {
  return {
    nameAr: overrides.name,
    category: 'Phones',
    sku: `SKU-${overrides.id}`,
    originalPrice: overrides.price,
    discountPercentage: 0,
    stock: 10,
    lowStockThreshold: 3,
    images: [],
    description: 'Test product',
    descriptionAr: 'منتج تجريبي',
    specifications: [],
    colors: [],
    variants: [],
    isSpecialOffer: false,
    isFeatured: false,
    isNewArrival: false,
    isBestSeller: false,
    isPublished: true,
    warrantyMonths: 12,
    rating: 4.5,
    reviewCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const DEFAULT_OPTIONS: WishlistOrganizeOptions = {
  sortBy: 'recent',
  brand: 'all',
  pricePreset: 'all',
  minPrice: null,
  maxPrice: null,
  recencyFilter: 'all',
};

test('parseStoredWishlistIds deduplicates valid IDs and handles malformed input safely', () => {
  assert.deepEqual(parseStoredWishlistIds(null), []);
  assert.deepEqual(parseStoredWishlistIds('not-json'), []);
  assert.deepEqual(parseStoredWishlistIds('{"id":1}'), []);
  assert.deepEqual(
    parseStoredWishlistIds('["prod-1", "prod-2", "prod-1", "", 42, "  prod-3  "]'),
    ['prod-1', 'prod-2', 'prod-3']
  );
});

test('toggleWishlistProductId adds missing IDs and removes existing IDs immutably', () => {
  const initial = ['prod-1'];
  const added = toggleWishlistProductId(initial, 'prod-2');
  assert.deepEqual(added, ['prod-1', 'prod-2']);
  assert.deepEqual(initial, ['prod-1']);

  const removed = toggleWishlistProductId(added, 'prod-1');
  assert.deepEqual(removed, ['prod-2']);

  assert.deepEqual(toggleWishlistProductId(removed, '   '), ['prod-2']);
});

test('getWishlistButtonCopy provides dynamic EN and AR labels and product-specific aria-labels', () => {
  const addEn = getWishlistButtonCopy(false, 'en', 'ACEFAST M12');
  assert.equal(addEn.label, 'Add to Wishlist');
  assert.equal(addEn.ariaLabel, 'Add ACEFAST M12 to Wishlist');

  const removeEn = getWishlistButtonCopy(true, 'en', 'ACEFAST M12');
  assert.equal(removeEn.label, 'Remove from Wishlist');
  assert.equal(removeEn.ariaLabel, 'Remove ACEFAST M12 from Wishlist');

  const addAr = getWishlistButtonCopy(false, 'ar');
  assert.equal(addAr.label, 'إضافة للمفضلة');
  assert.equal(addAr.ariaLabel, 'إضافة للمفضلة');

  const removeAr = getWishlistButtonCopy(true, 'ar', 'ACEFAST M12');
  assert.equal(removeAr.label, 'إزالة من المفضلة');
  assert.equal(removeAr.ariaLabel, 'إزالة ACEFAST M12 من المفضلة');
});

test('extractWishlistBrands and computeWishlistPriceBounds summarize saved wishlist metadata accurately', () => {
  const saved = [
    makeProduct({ id: 'p1', name: 'Cable', brand: 'Anker', price: 18 }),
    makeProduct({ id: 'p2', name: 'Galaxy S25', brand: 'Samsung', price: 1199 }),
    makeProduct({ id: 'p3', name: 'Power Bank', brand: 'anker', price: 45 }),
    makeProduct({ id: 'p4', name: 'iPhone 17', brand: 'Apple', price: 1350 }),
  ];

  assert.deepEqual(extractWishlistBrands(saved), [
    { brand: 'Anker', count: 2 },
    { brand: 'Apple', count: 1 },
    { brand: 'Samsung', count: 1 },
  ]);

  assert.deepEqual(computeWishlistPriceBounds(saved), { min: 18, max: 1350 });
  assert.deepEqual(computeWishlistPriceBounds([]), { min: 0, max: 0 });
});

test('filterAndSortWishlistProducts sorts by recently added date, price, and brand', () => {
  const products = [
    makeProduct({ id: 'p1', name: 'Earbuds', brand: 'Sony', price: 180, createdAt: '2026-01-10T00:00:00Z' }),
    makeProduct({ id: 'p2', name: 'Phone', brand: 'Apple', price: 1200, createdAt: '2026-02-01T00:00:00Z' }),
    makeProduct({ id: 'p3', name: 'Charger', brand: 'Anker', price: 35, createdAt: '2026-01-05T00:00:00Z' }),
    makeProduct({ id: 'p4', name: 'Watch', brand: 'Green Lion', price: 65, createdAt: '2026-03-01T00:00:00Z', isNewArrival: true }),
  ];
  // Addition order: p1 first, then p3, then p2, then p4 most recently saved
  const wishlistOrder = ['p1', 'p3', 'p2', 'p4'];

  assert.deepEqual(
    filterAndSortWishlistProducts(products, wishlistOrder, DEFAULT_OPTIONS).map((p) => p.id),
    ['p4', 'p2', 'p3', 'p1']
  );

  assert.deepEqual(
    filterAndSortWishlistProducts(products, wishlistOrder, {
      ...DEFAULT_OPTIONS,
      sortBy: 'price_asc',
    }).map((p) => p.id),
    ['p3', 'p4', 'p1', 'p2']
  );

  assert.deepEqual(
    filterAndSortWishlistProducts(products, wishlistOrder, {
      ...DEFAULT_OPTIONS,
      sortBy: 'price_desc',
    }).map((p) => p.id),
    ['p2', 'p1', 'p4', 'p3']
  );

  assert.deepEqual(
    filterAndSortWishlistProducts(products, wishlistOrder, {
      ...DEFAULT_OPTIONS,
      sortBy: 'brand_asc',
    }).map((p) => p.brand),
    ['Anker', 'Apple', 'Green Lion', 'Sony']
  );

  assert.deepEqual(
    filterAndSortWishlistProducts(products, wishlistOrder, {
      ...DEFAULT_OPTIONS,
      sortBy: 'brand_desc',
    }).map((p) => p.brand),
    ['Sony', 'Green Lion', 'Apple', 'Anker']
  );
});

test('filterAndSortWishlistProducts filters by brand, price preset, custom min/max, and recency cleanly', () => {
  const products = [
    makeProduct({ id: 'p1', name: 'Cable', brand: 'Anker', price: 25, isNewArrival: false }),
    makeProduct({ id: 'p2', name: 'Hub', brand: 'Anker', price: 120, isNewArrival: true }),
    makeProduct({ id: 'p3', name: 'iPhone', brand: 'Apple', price: 1299, isNewArrival: true }),
    makeProduct({ id: 'p4', name: 'Buds', brand: 'Sony', price: 220, isNewArrival: false }),
    makeProduct({ id: 'p5', name: 'Case', brand: 'Apple', price: 40, isNewArrival: true }),
  ];
  const wishlistOrder = ['p1', 'p2', 'p3', 'p4', 'p5'];

  // Filter by brand (case-insensitive)
  assert.deepEqual(
    filterAndSortWishlistProducts(products, wishlistOrder, {
      ...DEFAULT_OPTIONS,
      brand: 'apple',
    }).map((p) => p.id),
    ['p5', 'p3']
  );

  // Filter by price preset + custom bounds
  assert.deepEqual(
    filterAndSortWishlistProducts(products, wishlistOrder, {
      ...DEFAULT_OPTIONS,
      pricePreset: 'under_50',
      minPrice: 30,
    }).map((p) => p.id),
    ['p5']
  );

  // Filter by latest 3 saved + sort by price ascending
  assert.deepEqual(
    filterAndSortWishlistProducts(products, wishlistOrder, {
      ...DEFAULT_OPTIONS,
      recencyFilter: 'latest_3',
      sortBy: 'price_asc',
    }).map((p) => p.id),
    ['p5', 'p4', 'p3']
  );

  // Filter by New Arrivals only
  assert.deepEqual(
    filterAndSortWishlistProducts(products, wishlistOrder, {
      ...DEFAULT_OPTIONS,
      recencyFilter: 'new_arrivals',
    }).map((p) => p.id),
    ['p5', 'p3', 'p2']
  );

  assert.equal(hasActiveWishlistOrganizers(DEFAULT_OPTIONS), false);
  assert.equal(hasActiveWishlistOrganizers({ ...DEFAULT_OPTIONS, brand: 'Apple' }), true);
  assert.equal(hasActiveWishlistOrganizers({ ...DEFAULT_OPTIONS, minPrice: 100 }), true);
  assert.equal(hasActiveWishlistOrganizers({ ...DEFAULT_OPTIONS, sortBy: 'price_asc' }), true);
});

test('generateWishlistShareId, isValidWishlistShareId, and sanitizeSharedProductIds enforce safe constraints', () => {
  const idA = generateWishlistShareId({ nowMs: 1700000000000 });
  const idB = generateWishlistShareId({ nowMs: 1700000000000 });
  assert.equal(isValidWishlistShareId(idA), true);
  assert.equal(isValidWishlistShareId(idB), true);
  assert.notEqual(idA, idB);

  assert.equal(isValidWishlistShareId('short'), false);
  assert.equal(isValidWishlistShareId('bad id/slash'), false);

  const sanitized = sanitizeSharedProductIds([
    ' prod-1 ',
    'prod-2',
    'prod-1',
    '',
    'invalid/id',
    123,
    'prod-3',
  ]);
  assert.deepEqual(sanitized, ['prod-1', 'prod-2', 'prod-3']);
});

test('buildSharedWishlistUrl, parseSharedWishlistLocation, and mergeImportedWishlistIds handle public links cleanly', () => {
  const shareId = 'wl_share123_abcXYZ';
  const url = buildSharedWishlistUrl('https://onalaastore.com/', shareId);
  assert.equal(url, 'https://onalaastore.com/wishlist?share=wl_share123_abcXYZ');

  const fallbackUrl = buildSharedWishlistUrl('https://onalaastore.com', shareId, ['p1', 'p2', 'p1']);
  assert.equal(
    fallbackUrl,
    'https://onalaastore.com/wishlist?share=wl_share123_abcXYZ&items=p1%2Cp2'
  );

  const parsed = parseSharedWishlistLocation({
    search: '?share=wl_share123_abcXYZ&items=p1,p2',
  });
  assert.equal(parsed.shareId, shareId);
  assert.deepEqual(parsed.fallbackItemIds, ['p1', 'p2']);

  const merged = mergeImportedWishlistIds(['p1', 'p3'], ['p2', 'p1', 'p4']);
  assert.deepEqual(merged.nextIds, ['p1', 'p3', 'p2', 'p4']);
  assert.equal(merged.addedCount, 2);
});

test('copyTextToClipboard copies text via async clipboard API and falls back cleanly on error', async () => {
  let written = '';
  const okPrimary = await copyTextToClipboard('https://onalaastore.com/wishlist?share=abc12345', {
    writeText: async (text) => {
      written = text;
    },
  });
  assert.equal(okPrimary, true);
  assert.equal(written, 'https://onalaastore.com/wishlist?share=abc12345');

  let fallbackValue = '';
  const okFallback = await copyTextToClipboard('https://onalaastore.com/wishlist?share=xyz98765', {
    writeText: async () => {
      throw new Error('Clipboard blocked');
    },
    fallbackCopy: (text) => {
      fallbackValue = text;
      return true;
    },
  });
  assert.equal(okFallback, true);
  assert.equal(fallbackValue, 'https://onalaastore.com/wishlist?share=xyz98765');

  assert.equal(await copyTextToClipboard(''), false);
});

test('wishlist share message and WhatsApp/social URL builders generate localized Lebanon-ready links', () => {
  const shareUrl = 'https://onalaastore.com/wishlist?share=wl_abc12345_xyz';

  const enSingle = buildWishlistShareMessage({
    itemCount: 1,
    shareUrl,
    lang: 'en',
  });
  assert.equal(
    enSingle,
    `Check out my 1 saved favorite item at ON ALAA STORE Lebanon:\n${shareUrl}`
  );

  const enPlural = buildWishlistShareMessage({
    itemCount: 4,
    shareUrl,
    lang: 'en',
  });
  assert.match(enPlural, /4 saved favorite items at ON ALAA STORE Lebanon/);
  assert.ok(enPlural.endsWith(shareUrl));

  const arMessage = buildWishlistShareMessage({
    itemCount: 3,
    shareUrl,
    lang: 'ar',
  });
  assert.match(arMessage, /أون علاء ستور لبنان/);
  assert.match(arMessage, /3 منتجات/);
  assert.ok(arMessage.endsWith(shareUrl));

  const waUrl = buildWishlistWhatsAppShareUrl({
    itemCount: 2,
    shareUrl,
    lang: 'en',
  });
  assert.ok(waUrl.startsWith('https://wa.me/?text='));
  assert.equal(decodeURIComponent(waUrl.slice('https://wa.me/?text='.length)).includes(shareUrl), true);

  const social = buildWishlistSocialShareUrls({
    itemCount: 2,
    shareUrl: ` ${shareUrl} `,
    lang: 'ar',
  });
  assert.equal(social.whatsapp.startsWith('https://wa.me/?text='), true);
  assert.equal(
    social.facebook.startsWith(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`
    ),
    true
  );
  assert.equal(
    social.telegram.startsWith(
      `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}`
    ),
    true
  );
  assert.equal(decodeURIComponent(social.telegram).includes('منتجين'), true);

  const nativeData = buildWishlistNativeShareData({
    itemCount: 1,
    shareUrl,
    lang: 'en',
  });
  assert.equal(nativeData.title, 'My Wishlist — ON ALAA STORE');
  assert.equal(nativeData.url, shareUrl);
  assert.match(nativeData.text, /ON ALAA STORE Lebanon/);
});
