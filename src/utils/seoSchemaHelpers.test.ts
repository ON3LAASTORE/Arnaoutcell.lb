import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAggregateRatingSchema,
  buildInventoryItemListSchema,
  buildProductBreadcrumbSchema,
  buildProductSchema,
  buildStructuredDataGraph,
  collectProductSchemaImages,
  selectInventoryProductsForSchema,
} from './seoSchemaHelpers';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS, INITIAL_STORE_SETTINGS } from '../data/initialData';

test('buildProductSchema produces valid Schema.org Product with Offer, shipping, returns, specs, and GTIN', () => {
  const sample = INITIAL_PRODUCTS[0];
  const schema = buildProductSchema(sample, {
    origin: 'https://onalaastore.example.com',
    storeName: 'ON ALAA STORE',
    lang: 'en',
    fallbackImage: 'https://onalaastore.example.com/on-alaa-store-profile.png',
  });

  assert.equal(schema['@type'], 'Product');
  assert.equal(schema.name, sample.name);
  assert.equal(schema.sku, sample.sku);
  assert.equal(schema.mpn, sample.id);
  assert.equal(schema.gtin, sample.barcode);
  assert.deepEqual(schema.brand, { '@type': 'Brand', name: sample.brand });

  const offers = schema.offers as Record<string, unknown>;
  assert.equal(offers['@type'], 'Offer');
  assert.equal(offers.priceCurrency, 'USD');
  assert.equal(offers.price, sample.price);
  assert.equal(offers.availability, 'https://schema.org/InStock');
  assert.ok(offers.shippingDetails);
  assert.ok(offers.hasMerchantReturnPolicy);
  assert.ok(Array.isArray(schema.additionalProperty));
  assert.equal(schema.aggregateRating, undefined);
});

test('buildProductSchema includes aggregateRating and reviews when reviews exist and avoids data URLs', () => {
  const productWithReviews = {
    ...INITIAL_PRODUCTS[0],
    stock: 0,
    images: ['data:image/png;base64,AAAA', '/local-phone.png'],
    rating: 4.8,
    reviewCount: 2,
    reviews: [
      {
        id: 'rev-1',
        userName: 'Karim N.',
        rating: 5,
        comment: 'Original sealed box, delivered to Beirut same day.',
        date: '2026-11-10',
        verifiedPurchase: true,
      },
    ],
  };

  const images = collectProductSchemaImages(
    productWithReviews,
    'https://onalaastore.example.com',
    '/fallback.png'
  );
  assert.ok(images.every((url) => url.startsWith('https://')));
  assert.ok(images.includes('https://onalaastore.example.com/local-phone.png'));

  const schema = buildProductSchema(productWithReviews, {
    origin: 'https://onalaastore.example.com',
    storeName: 'ON ALAA STORE',
    lang: 'en',
  });

  const offers = schema.offers as Record<string, unknown>;
  assert.equal(offers.availability, 'https://schema.org/OutOfStock');
  assert.deepEqual(schema.aggregateRating, {
    '@type': 'AggregateRating',
    ratingValue: 4.8,
    reviewCount: 2,
    ratingCount: 2,
    bestRating: 5,
    worstRating: 1,
  });
  const reviews = schema.review as Array<Record<string, unknown>>;
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0]['@type'], 'Review');
});

test('buildStructuredDataGraph outputs ElectronicsStore, WebSite, and inventory ItemList of Product schemas on catalog views', () => {
  const graphDoc = buildStructuredDataGraph({
    currentView: 'home',
    products: INITIAL_PRODUCTS,
    lang: 'en',
    storeSettings: INITIAL_STORE_SETTINGS,
    origin: 'https://onalaastore.example.com',
    metaDescription: 'Official electronics store in Chouf.',
    canonicalUrl: 'https://onalaastore.example.com/',
    logoUrl: '/on-alaa-store-profile.png',
  });

  assert.equal(graphDoc['@context'], 'https://schema.org');
  const graph = graphDoc['@graph'] as Array<Record<string, unknown>>;
  assert.ok(graph.some((node) => node['@type'] === 'ElectronicsStore'));
  assert.ok(graph.some((node) => node['@type'] === 'WebSite'));

  const itemList = graph.find((node) => node['@type'] === 'ItemList');
  assert.ok(itemList);
  const elements = itemList!.itemListElement as Array<Record<string, unknown>>;
  assert.ok(elements.length > 0 && elements.length <= 24);
  assert.equal((elements[0].item as Record<string, unknown>)['@type'], 'Product');
});

test('buildStructuredDataGraph outputs Product and BreadcrumbList on product-detail view and filters unpublished items', () => {
  const unpublished = { ...INITIAL_PRODUCTS[0], id: 'hidden-prod', isPublished: false };
  const visibleOnly = selectInventoryProductsForSchema([unpublished, INITIAL_PRODUCTS[1]], {
    currentView: 'products',
  });
  assert.equal(visibleOnly.length, 1);
  assert.equal(visibleOnly[0].id, INITIAL_PRODUCTS[1].id);

  const listSchema = buildInventoryItemListSchema(visibleOnly, {
    origin: 'https://onalaastore.example.com',
    storeName: 'ON ALAA STORE',
    lang: 'en',
    listName: 'Store Inventory',
    listUrl: 'https://onalaastore.example.com/#/products',
  });
  assert.equal(listSchema.numberOfItems, 1);

  const detailGraphDoc = buildStructuredDataGraph({
    currentView: 'product-detail',
    activeProduct: INITIAL_PRODUCTS[1],
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    lang: 'ar',
    storeSettings: INITIAL_STORE_SETTINGS,
    origin: 'https://onalaastore.example.com',
    metaDescription: 'Product detail',
    canonicalUrl: `https://onalaastore.example.com/product/${INITIAL_PRODUCTS[1].id}`,
    logoUrl: '/on-alaa-store-profile.png',
  });

  const graph = detailGraphDoc['@graph'] as Array<Record<string, unknown>>;
  const productNode = graph.find((node) => node['@type'] === 'Product');
  assert.ok(productNode);
  assert.equal(productNode!.name, INITIAL_PRODUCTS[1].nameAr);
  const breadcrumbNode = graph.find((node) => node['@type'] === 'BreadcrumbList');
  assert.ok(breadcrumbNode);
  const crumbs = breadcrumbNode!.itemListElement as Array<Record<string, unknown>>;
  assert.ok(crumbs.length >= 4);
  assert.ok(crumbs.every((c) => !String(c.item).includes('#/')));
  assert.equal(crumbs[0].position, 1);
  assert.equal(crumbs[1].name, 'المنتجات');
  assert.equal(crumbs[1].item, 'https://onalaastore.example.com/products');
  assert.ok(String(crumbs[2].item).startsWith('https://onalaastore.example.com/category/'));
  assert.equal(crumbs[crumbs.length - 1].name, INITIAL_PRODUCTS[1].nameAr);
  assert.equal(
    crumbs[crumbs.length - 1].item,
    `https://onalaastore.example.com/product/${INITIAL_PRODUCTS[1].id}`
  );
  assert.equal(
    breadcrumbNode!['@id'],
    `https://onalaastore.example.com/product/${INITIAL_PRODUCTS[1].id}#breadcrumb`
  );
});

test('buildAggregateRatingSchema computes averages from reviews, clamps values, and omits empty review counts', () => {
  assert.equal(buildAggregateRatingSchema({ rating: 4.9, reviewCount: 0, reviews: [] }), undefined);

  // Computes average directly from stored reviews when product.rating is 0
  const fromReviews = buildAggregateRatingSchema({
    rating: 0,
    reviewCount: 2,
    reviews: [
      { id: 'r1', userName: 'A', rating: 5, comment: 'Great', date: '2026-12-01', verifiedPurchase: true },
      { id: 'r2', userName: 'B', rating: 4, comment: 'Good', date: '2026-12-02', verifiedPurchase: true },
    ],
  });
  assert.deepEqual(fromReviews, {
    '@type': 'AggregateRating',
    ratingValue: 4.5,
    reviewCount: 2,
    ratingCount: 2,
    bestRating: 5,
    worstRating: 1,
  });

  // Clamps out-of-range rating strictly to [1, 5]
  const clamped = buildAggregateRatingSchema({ rating: 7.4, reviewCount: 3, reviews: [] });
  assert.equal(clamped?.ratingValue, 5);
  assert.equal(clamped?.ratingCount, 3);
});

test('buildProductBreadcrumbSchema builds English clean URL hierarchy with category slug and brand', () => {
  const sample = INITIAL_PRODUCTS[0];
  const node = buildProductBreadcrumbSchema(sample, {
    origin: 'https://onalaastore.com/',
    storeName: 'ON ALAA STORE',
    lang: 'en',
    categories: INITIAL_CATEGORIES,
  });
  assert.equal(node['@type'], 'BreadcrumbList');
  assert.equal(node['@id'], `https://onalaastore.com/product/${sample.id}#breadcrumb`);
  const list = node.itemListElement as Array<{ position: number; name: string; item: string }>;
  assert.equal(list.length, 5);
  assert.equal(list[0].item, 'https://onalaastore.com/');
  assert.equal(list[1].name, 'Products');
  assert.equal(list[1].item, 'https://onalaastore.com/products');
  assert.equal(list[2].name, 'Phones');
  assert.equal(list[2].item, 'https://onalaastore.com/category/phones');
  assert.equal(list[3].name, sample.brand);
  assert.equal(list[3].item, `https://onalaastore.com/brand/${encodeURIComponent(sample.brand)}`);
  assert.equal(list[4].name, sample.name);
  assert.equal(list[4].item, `https://onalaastore.com/product/${sample.id}`);
});

test('buildStructuredDataGraph reflects selectedVariantId and selectedColor in Product offer and SKU', () => {
  const variantProduct = {
    ...INITIAL_PRODUCTS[0],
    colors: [
      {
        id: 'color-graphite',
        name: 'Graphite',
        priceAdjustment: 30,
        imageUrl: '/products/graphite.webp',
      },
    ],
    variants: [
      {
        id: 'var-512',
        name: '512GB',
        sku: 'SKU-512-TEST',
        price: 1500,
        stock: 3,
        image: '/products/512.webp',
      },
    ],
  };

  const detailGraphDoc = buildStructuredDataGraph({
    currentView: 'product-detail',
    activeProduct: variantProduct,
    selectedVariantId: 'var-512',
    selectedColor: 'Graphite',
    products: [variantProduct],
    lang: 'en',
    storeSettings: INITIAL_STORE_SETTINGS,
    origin: 'https://onalaastore.example.com',
    metaDescription: 'Variant product detail',
    canonicalUrl: `https://onalaastore.example.com/product/${variantProduct.id}`,
    logoUrl: '/on-alaa-store-profile.png',
  });

  const graph = detailGraphDoc['@graph'] as Array<Record<string, unknown>>;
  const productNode = graph.find((node) => node['@type'] === 'Product');
  assert.ok(productNode);
  assert.equal(productNode!.sku, 'SKU-512-TEST');
  assert.equal(productNode!.color, 'Graphite');
  const offers = productNode!.offers as Record<string, unknown>;
  assert.equal(offers.price, 1530);
  const images = productNode!.image as string[];
  assert.equal(images[0], 'https://onalaastore.example.com/products/512.webp');
  assert.ok(images.includes('https://onalaastore.example.com/products/graphite.webp'));
});
