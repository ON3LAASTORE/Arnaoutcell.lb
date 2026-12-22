import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProductBreadcrumbJsonLdMarkup,
  buildProductJsonLdMarkup,
  injectProductBreadcrumbJsonLdSchema,
  injectProductJsonLdSchema,
  PRODUCT_BREADCRUMB_JSONLD_SCRIPT_ID,
  PRODUCT_JSONLD_SCRIPT_ID,
  removeProductJsonLdSchema,
  serializeJsonLdSafe,
} from './productJsonLdInjector';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS } from '../data/initialData';
import { Product } from '../types';

class MockScriptElement {
  id = '';
  type = '';
  textContent: string | null = null;
  private attributes = new Map<string, string>();
  private parent: MockHeadElement | null = null;

  attachTo(parent: MockHeadElement) {
    this.parent = parent;
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string) {
    this.attributes.delete(name);
  }

  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((child) => child !== this);
      this.parent = null;
    }
  }
}

class MockHeadElement {
  children: MockScriptElement[] = [];

  appendChild(el: MockScriptElement) {
    el.attachTo(this);
    this.children.push(el);
    return el;
  }
}

function createMockDocument() {
  const head = new MockHeadElement();
  const doc = {
    head,
    createElement(tag: string) {
      assert.equal(tag, 'script');
      return new MockScriptElement();
    },
    getElementById(id: string) {
      return head.children.find((child) => child.id === id) ?? null;
    },
  };
  return {
    head,
    document: doc as unknown as Document,
  };
}

const SAMPLE_VARIANT_PRODUCT: Product = {
  ...INITIAL_PRODUCTS[0],
  id: 'prod-variant-test',
  name: 'iPhone 17 Pro Max',
  nameAr: 'آيفون 17 برو ماكس',
  brand: 'Apple',
  category: 'Smartphones',
  sku: 'OAA-IP17-BASE',
  barcode: '0194253000012',
  price: 1399,
  originalPrice: 1499,
  stock: 8,
  images: ['/products/iphone-base.webp'],
  colors: [
    { id: 'color-silver', name: 'Silver', priceAdjustment: 0, imageUrl: '/products/iphone-silver.webp' },
    { id: 'color-graphite', name: 'Graphite', priceAdjustment: 25, imageUrl: '/products/iphone-graphite.webp' },
  ],
  variants: [
    {
      id: 'var-256gb',
      name: '256GB',
      sku: 'OAA-IP17-256',
      price: 1399,
      stock: 5,
      image: '/products/iphone-256.webp',
    },
    {
      id: 'var-512gb',
      name: '512GB',
      sku: 'OAA-IP17-512',
      price: 1599,
      stock: 0,
      image: '/products/iphone-512.webp',
    },
  ],
  reviews: [
    {
      id: 'rev-100',
      userName: 'Tariq H.',
      rating: 5,
      comment: 'Fast delivery in Beirut and sealed official warranty.',
      date: '2026-11-12',
      verifiedPurchase: true,
    },
  ],
  rating: 4.9,
  reviewCount: 1,
};

test('buildProductJsonLdMarkup resolves variant price, SKU, availability, color adjustment, priority image, and reviews', () => {
  const payload = buildProductJsonLdMarkup(SAMPLE_VARIANT_PRODUCT, {
    origin: 'https://onalaastore.com/',
    storeName: 'ON ALAA STORE',
    lang: 'en',
    selectedVariantId: 'var-512gb',
    selectedColor: 'Graphite',
  });

  assert.equal(payload['@context'], 'https://schema.org');
  assert.equal(payload['@type'], 'Product');
  assert.equal(payload.name, 'iPhone 17 Pro Max');
  assert.equal(payload.sku, 'OAA-IP17-512');
  assert.equal(payload.color, 'Graphite');

  const images = payload.image as string[];
  assert.ok(Array.isArray(images));
  assert.equal(images[0], 'https://onalaastore.com/products/iphone-512.webp');
  assert.ok(images.includes('https://onalaastore.com/products/iphone-graphite.webp'));

  // Color showcase image is promoted first when selected variant does not override image
  const colorOnlyPayload = buildProductJsonLdMarkup(SAMPLE_VARIANT_PRODUCT, {
    origin: 'https://onalaastore.com/',
    storeName: 'ON ALAA STORE',
    lang: 'en',
    selectedColor: 'Graphite',
  });
  assert.equal(
    (colorOnlyPayload.image as string[])[0],
    'https://onalaastore.com/products/iphone-graphite.webp'
  );

  const offers = payload.offers as Record<string, unknown>;
  assert.equal(offers['@type'], 'Offer');
  assert.equal(offers.price, 1624); // 1599 + 25 Graphite adjustment
  assert.equal(offers.priceCurrency, 'USD');
  assert.equal(offers.availability, 'https://schema.org/OutOfStock');
  assert.ok(offers.shippingDetails);
  assert.ok(offers.hasMerchantReturnPolicy);
  assert.ok(payload.aggregateRating);
  assert.ok(Array.isArray(payload.review));
});

test('buildProductJsonLdMarkup falls back to OG image endpoint when product has no raster images and supports Arabic localization', () => {
  const emptyImageProduct: Product = {
    ...SAMPLE_VARIANT_PRODUCT,
    id: 'prod-no-img',
    images: ['data:image/png;base64,AAAA'],
    colors: [],
    colorImages: undefined,
    variants: [],
  };

  const payload = buildProductJsonLdMarkup(emptyImageProduct, {
    origin: 'https://onalaastore.com',
    storeName: 'ON ALAA STORE',
    lang: 'ar',
  });

  assert.equal(payload.name, 'آيفون 17 برو ماكس');
  assert.deepEqual(payload.image, ['https://onalaastore.com/api/seo/og-image/prod-no-img']);
});

test('serializeJsonLdSafe escapes closing HTML tags cleanly', () => {
  const raw = serializeJsonLdSafe({
    '@context': 'https://schema.org',
    description: 'Test </script><script>alert(1)</script>',
  });
  assert.ok(!raw.includes('</script>'));
  assert.ok(raw.includes('<\\/script>'));
});

test('injectProductJsonLdSchema mounts, updates in place without duplicates, and cleans up on unmount', () => {
  const { document, head } = createMockDocument();

  const cleanup1 = injectProductJsonLdSchema(SAMPLE_VARIANT_PRODUCT, {
    targetDocument: document,
    origin: 'https://onalaastore.com',
    selectedVariantId: 'var-256gb',
    selectedColor: 'Silver',
  });

  assert.equal(head.children.length, 1);
  const el = document.getElementById(PRODUCT_JSONLD_SCRIPT_ID) as unknown as MockScriptElement;
  assert.ok(el);
  assert.equal(el.type, 'application/ld+json');
  assert.equal(el.getAttribute('data-product-id'), SAMPLE_VARIANT_PRODUCT.id);
  assert.equal(el.getAttribute('data-variant-id'), 'var-256gb');
  assert.equal(el.getAttribute('data-color'), 'Silver');

  const parsed1 = JSON.parse(el.textContent || '{}');
  assert.equal(parsed1.sku, 'OAA-IP17-256');
  assert.equal((parsed1.offers as Record<string, unknown>).price, 1399);

  // Subsequent update reuses the same <script> tag instead of appending duplicates
  const cleanup2 = injectProductJsonLdSchema(SAMPLE_VARIANT_PRODUCT, {
    targetDocument: document,
    origin: 'https://onalaastore.com',
    selectedVariantId: 'var-512gb',
    selectedColor: 'Graphite',
  });

  assert.equal(head.children.length, 1);
  assert.equal(el.getAttribute('data-variant-id'), 'var-512gb');
  assert.equal(el.getAttribute('data-color'), 'Graphite');
  const parsed2 = JSON.parse(el.textContent || '{}');
  assert.equal(parsed2.sku, 'OAA-IP17-512');
  assert.equal((parsed2.offers as Record<string, unknown>).price, 1624);

  cleanup2();
  assert.equal(head.children.length, 0);
  assert.equal(removeProductJsonLdSchema(document), false);

  // Stale cleanup call on empty head is safe no-op
  cleanup1();
  assert.equal(head.children.length, 0);
});

test('injectProductBreadcrumbJsonLdSchema mounts clean BreadcrumbList JSON-LD and cleans up on unmount', () => {
  const { document, head } = createMockDocument();
  const payload = buildProductBreadcrumbJsonLdMarkup(SAMPLE_VARIANT_PRODUCT, {
    origin: 'https://onalaastore.com',
    storeName: 'ON ALAA STORE',
    lang: 'en',
    categories: INITIAL_CATEGORIES,
  });

  assert.equal(payload['@context'], 'https://schema.org');
  assert.equal(payload['@type'], 'BreadcrumbList');
  assert.equal(payload['@id'], `https://onalaastore.com/product/${SAMPLE_VARIANT_PRODUCT.id}#breadcrumb`);

  const cleanup = injectProductBreadcrumbJsonLdSchema(SAMPLE_VARIANT_PRODUCT, {
    targetDocument: document,
    origin: 'https://onalaastore.com',
    storeName: 'ON ALAA STORE',
    lang: 'en',
    categories: INITIAL_CATEGORIES,
  });

  assert.equal(head.children.length, 1);
  const el = document.getElementById(PRODUCT_BREADCRUMB_JSONLD_SCRIPT_ID) as unknown as MockScriptElement;
  assert.ok(el);
  assert.equal(el.type, 'application/ld+json');
  const parsed = JSON.parse(el.textContent || '{}');
  assert.equal(parsed['@type'], 'BreadcrumbList');
  assert.ok(Array.isArray(parsed.itemListElement));
  assert.ok(parsed.itemListElement.every((item: { item: string }) => !item.item.includes('#/')));

  cleanup();
  assert.equal(head.children.length, 0);
});
