import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSeoMetaManager,
  normalizeSeoText,
  optimizeSeoDescription,
  optimizeSeoTitle,
  SeoHistoryLike,
  SeoMetaDocumentLike,
  SeoMetaElementLike,
  syncDynamicNavigationHistory,
} from './seoMetaManager';
import {
  buildDynamicNavigationPath,
  buildRouteSeoMetadata,
  parseDynamicNavigationLocation,
} from './seoMetaHelpers';
import { injectRouteSeoIntoHtml } from './seoHtmlInjector';
import {
  INITIAL_BRANDS,
  INITIAL_CATEGORIES,
  INITIAL_PRODUCTS,
  INITIAL_STORE_SETTINGS,
} from '../data/initialData';

interface MockElement extends SeoMetaElementLike {
  tagName: string;
  attributes: Map<string, string>;
}

function createMockDocument(): {
  doc: SeoMetaDocumentLike;
  headChildren: MockElement[];
  getMetaContent: (attr: 'name' | 'property' | 'http-equiv', key: string) => string | null;
  countMetaTags: (attr: 'name' | 'property' | 'http-equiv', key: string) => number;
  countCanonicals: () => number;
  getCanonicalHref: () => string | null;
} {
  const headChildren: MockElement[] = [];
  const docElementAttrs = new Map<string, string>();
  const docElement = {
    lang: 'en',
    dir: 'ltr',
    setAttribute(name: string, value: string) {
      docElementAttrs.set(name, value);
    },
  };

  const makeElement = (tagName: string): MockElement => {
    const attributes = new Map<string, string>();
    const el: MockElement = {
      tagName: tagName.toLowerCase(),
      attributes,
      textContent: '',
      setAttribute(name: string, value: string) {
        attributes.set(name, value);
        if (name === 'id') el.id = value;
        if (name === 'type') el.type = value;
      },
      getAttribute(name: string) {
        return attributes.get(name) ?? null;
      },
      removeAttribute(name: string) {
        attributes.delete(name);
      },
      remove() {
        const idx = headChildren.indexOf(el);
        if (idx >= 0) {
          headChildren.splice(idx, 1);
        }
      },
    };
    return el;
  };

  const doc: SeoMetaDocumentLike = {
    title: '',
    documentElement: docElement,
    head: {
      appendChild(node: SeoMetaElementLike) {
        headChildren.push(node as MockElement);
        return node;
      },
    },
    createElement(tagName: string) {
      return makeElement(tagName);
    },
    getElementById(id: string) {
      return headChildren.find((el) => el.id === id || el.getAttribute('id') === id) ?? null;
    },
    querySelector(selector: string) {
      const metaMatch = selector.match(/^meta\[(name|property|http-equiv)="([^"]+)"\]$/);
      if (metaMatch) {
        const [, attr, key] = metaMatch;
        return (
          headChildren.find(
            (el) => el.tagName === 'meta' && el.getAttribute(attr) === key
          ) ?? null
        );
      }
      if (selector === 'link[rel="canonical"]') {
        return (
          headChildren.find(
            (el) => el.tagName === 'link' && el.getAttribute('rel') === 'canonical'
          ) ?? null
        );
      }
      return null;
    },
  };

  return {
    doc,
    headChildren,
    getMetaContent(attr, key) {
      return doc.querySelector(`meta[${attr}="${key}"]`)?.getAttribute('content') ?? null;
    },
    countMetaTags(attr, key) {
      return headChildren.filter(
        (el) => el.tagName === 'meta' && el.getAttribute(attr) === key
      ).length;
    },
    countCanonicals() {
      return headChildren.filter(
        (el) => el.tagName === 'link' && el.getAttribute('rel') === 'canonical'
      ).length;
    },
    getCanonicalHref() {
      return doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null;
    },
  };
}

test('normalizeSeoText, optimizeSeoTitle, and optimizeSeoDescription enforce clean SEO bounds', () => {
  assert.equal(normalizeSeoText('  <b>Apple</b>   iPhone   16  '), 'Apple iPhone 16');

  const shortTitle = optimizeSeoTitle('Phones in Lebanon | ON ALAA STORE', 'ON ALAA STORE');
  assert.equal(shortTitle, 'Phones in Lebanon | ON ALAA STORE');

  const overlongTitle = optimizeSeoTitle(
    'Apple iPhone 16 Pro Max 1TB Desert Titanium Unlocked Flagship Smartphone Edition | ON ALAA STORE',
    'ON ALAA STORE',
    68
  );
  assert.ok(overlongTitle.length <= 68);
  assert.ok(overlongTitle.endsWith('| ON ALAA STORE'));
  assert.ok(overlongTitle.includes('…'));

  const shortDesc = optimizeSeoDescription('Shop genuine iPhones.');
  assert.ok(shortDesc.length >= 60 && shortDesc.length <= 160);
  assert.ok(shortDesc.includes('Lebanon'));

  const longDesc = optimizeSeoDescription(
    'Authentic smartphones, fast GaN chargers, laptops, earbuds, and gaming accessories with official brand warranty, same-day Chouf dispatch, and fast courier delivery across every region of Lebanon.'
  );
  assert.ok(longDesc.length <= 160);
  assert.ok(longDesc.endsWith('…'));
});

test('buildDynamicNavigationPath & parseDynamicNavigationLocation provide clean indexable URLs across views', () => {
  const phonesSlug = INITIAL_CATEGORIES[0].slug;
  const catPath = buildDynamicNavigationPath({
    currentView: 'products',
    categorySlug: phonesSlug,
  });
  assert.equal(catPath, `/category/${encodeURIComponent(phonesSlug)}`);

  assert.deepEqual(parseDynamicNavigationLocation({ pathname: catPath }), {
    view: 'products',
    productId: null,
    variantId: null,
    color: null,
    categorySlug: phonesSlug,
    brandName: null,
    searchQuery: '',
    collectionPreset: 'all',
  });

  const brandPath = buildDynamicNavigationPath({
    currentView: 'products',
    brandName: 'Anker',
  });
  assert.equal(brandPath, '/brand/Anker');
  assert.equal(parseDynamicNavigationLocation({ pathname: brandPath }).brandName, 'Anker');

  assert.equal(buildDynamicNavigationPath({ currentView: 'offers' }), '/offers');
  assert.equal(parseDynamicNavigationLocation({ pathname: '/offers' }).view, 'offers');
  assert.equal(parseDynamicNavigationLocation({ pathname: '/policy-privacy' }).view, 'policy-privacy');

  // Legacy hash routes resolve cleanly to non-hash view state
  const legacyParsed = parseDynamicNavigationLocation({
    pathname: '/',
    hash: '#/categories',
  });
  assert.equal(legacyParsed.view, 'categories');

  // Clean canonical URLs contain no `#/` fragment on indexable views
  const offersMeta = buildRouteSeoMetadata({
    currentView: 'offers',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin: 'https://onalaastore.com',
  });
  assert.equal(offersMeta.canonicalUrl, 'https://onalaastore.com/offers');
  assert.equal(offersMeta.robots, 'index, follow');

  // Internal search queries stay crawlable for links while avoiding search-result index bloat
  const searchMeta = buildRouteSeoMetadata({
    currentView: 'products',
    searchQuery: 'charger',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin: 'https://onalaastore.com',
  });
  assert.equal(searchMeta.robots, 'noindex, follow');
  assert.equal(searchMeta.canonicalUrl, 'https://onalaastore.com/products?q=charger');
});

test('SeoMetaManager dynamically updates title, description, canonical, OG tags, and JSON-LD across category, product, and view transitions without duplicates', () => {
  const mock = createMockDocument();
  const manager = createSeoMetaManager({
    targetDocument: mock.doc,
    defaultOrigin: 'https://onalaastore.com',
    defaultStoreName: 'ON ALAA STORE',
  });

  // 1. Initial Home route
  const homeState = manager.updateForRoute({
    currentView: 'home',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeSettings: INITIAL_STORE_SETTINGS,
  });
  assert.ok(mock.doc.title.includes('ON ALAA STORE'));
  assert.equal(mock.getCanonicalHref(), 'https://onalaastore.com/');
  assert.equal(mock.getMetaContent('name', 'robots'), 'index, follow');
  assert.equal(mock.getMetaContent('property', 'og:type'), 'website');
  assert.ok(homeState.meta.metaDescription.length <= 160);
  assert.ok(mock.doc.getElementById('schema-structured-data')?.textContent?.includes('ElectronicsStore'));

  // 2. Navigate to a specific Product Category (EN + AR)
  const category = INITIAL_CATEGORIES[0];
  manager.updateForCategory(category, {
    products: INITIAL_PRODUCTS,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeSettings: INITIAL_STORE_SETTINGS,
  });
  assert.ok(mock.doc.title.includes(category.name));
  assert.ok(mock.getMetaContent('name', 'description')?.includes(category.name));
  assert.equal(
    mock.getCanonicalHref(),
    `https://onalaastore.com/category/${encodeURIComponent(category.slug)}`
  );
  assert.equal(mock.countMetaTags('name', 'description'), 1);
  assert.equal(mock.countCanonicals(), 1);

  manager.updateForCategory(category, {
    products: INITIAL_PRODUCTS,
    brands: INITIAL_BRANDS,
    lang: 'ar',
    storeSettings: INITIAL_STORE_SETTINGS,
  });
  assert.equal(mock.doc.documentElement?.lang, 'ar');
  assert.equal(mock.doc.documentElement?.dir, 'rtl');
  assert.ok(mock.doc.title.includes(category.nameAr));
  assert.equal(mock.getMetaContent('property', 'og:locale'), 'ar_LB');

  // 3. Navigate to active Product page (with standalone Product JSON-LD + product:* tags)
  const product = INITIAL_PRODUCTS[0];
  manager.updateForProduct(product, {
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeSettings: INITIAL_STORE_SETTINGS,
    injectStandaloneProductJsonLd: true,
  });
  assert.equal(mock.doc.documentElement?.lang, 'en');
  assert.equal(mock.doc.documentElement?.dir, 'ltr');
  assert.ok(mock.doc.title.includes(product.name));
  assert.equal(
    mock.getCanonicalHref(),
    `https://onalaastore.com/product/${encodeURIComponent(product.id)}`
  );
  assert.equal(mock.getMetaContent('property', 'og:type'), 'product');
  assert.equal(
    mock.getMetaContent('property', 'product:price:amount'),
    Number(product.price).toFixed(2)
  );
  assert.equal(mock.getMetaContent('property', 'product:brand'), product.brand);
  assert.ok(
    mock.doc.getElementById('product-json-ld-schema')?.textContent?.includes('"@type":"Product"')
  );

  // 4. Imperative title & description updates keep OG/Twitter tags synchronized
  const updatedTitle = manager.updateTitle('Flash Promo: iPhone 16 Pro Max | ON ALAA STORE');
  assert.equal(mock.doc.title, updatedTitle);
  assert.equal(mock.getMetaContent('property', 'og:title'), updatedTitle);
  assert.equal(mock.getMetaContent('name', 'twitter:title'), updatedTitle);

  const updatedDesc = manager.updateDescription(
    'Limited-time flagship smartphone offer with genuine warranty and rapid Lebanon delivery.'
  );
  assert.equal(mock.getMetaContent('name', 'description'), updatedDesc);
  assert.equal(mock.getMetaContent('property', 'og:description'), updatedDesc);
  assert.equal(mock.getMetaContent('name', 'twitter:description'), updatedDesc);

  // 5. Transition to checkout (noindex) removes all stale product:* tags & standalone Product schema cleanly
  manager.updateForRoute({
    currentView: 'checkout',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    lang: 'en',
    storeSettings: INITIAL_STORE_SETTINGS,
  });
  assert.equal(mock.getMetaContent('name', 'robots'), 'noindex, nofollow');
  assert.equal(mock.getMetaContent('property', 'og:type'), 'website');
  assert.equal(mock.getMetaContent('property', 'product:price:amount'), null);
  assert.equal(mock.getMetaContent('property', 'product:brand'), null);
  assert.equal(mock.doc.getElementById('product-json-ld-schema'), null);
  assert.equal(mock.countMetaTags('name', 'description'), 1);
  assert.equal(mock.countMetaTags('property', 'og:title'), 1);
  assert.equal(mock.countCanonicals(), 1);
});

test('syncDynamicNavigationHistory pushes clean URLs and protects security reset tokens', () => {
  const calls: Array<{ type: 'push' | 'replace'; url: string }> = [];
  const mockHistory: SeoHistoryLike = {
    pushState(_data, _unused, url) {
      calls.push({ type: 'push', url: String(url) });
    },
    replaceState(_data, _unused, url) {
      calls.push({ type: 'replace', url: String(url) });
    },
  };

  const pushed = syncDynamicNavigationHistory(
    { currentView: 'products', categorySlug: 'smartphones' },
    {
      locationObj: { pathname: '/', search: '', hash: '' },
      historyObj: mockHistory,
    }
  );
  assert.equal(pushed, '/category/smartphones');
  assert.deepEqual(calls, [{ type: 'push', url: '/category/smartphones' }]);

  // Security reset token query parameters must never be overwritten
  const skipped = syncDynamicNavigationHistory(
    { currentView: 'admin' },
    {
      locationObj: { pathname: '/', search: '?reset_token=abc123', hash: '' },
      historyObj: mockHistory,
    }
  );
  assert.equal(skipped, null);
  assert.equal(calls.length, 1);
});

test('SeoMetaManager & injectRouteSeoIntoHtml manage custom ON ALAA STORE OpenGraph and Twitter Card tags cleanly without duplicates', () => {
  const mock = createMockDocument();
  const manager = createSeoMetaManager({
    targetDocument: mock.doc,
    defaultOrigin: 'https://onalaastore.com',
    defaultStoreName: 'ON ALAA STORE',
  });

  manager.updateForRoute({
    currentView: 'home',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeSettings: INITIAL_STORE_SETTINGS,
  });

  assert.equal(
    mock.getMetaContent('property', 'og:image'),
    'https://onalaastore.com/images/on-alaa-store-catalog-og.jpg'
  );
  assert.equal(mock.getMetaContent('property', 'og:locale:alternate'), 'ar_LB');
  assert.equal(
    mock.getMetaContent('property', 'og:see_also'),
    'https://www.instagram.com/onalaastore.lb/'
  );
  assert.equal(mock.getMetaContent('property', 'business:contact_data:locality'), 'Chouf');
  assert.equal(mock.getMetaContent('property', 'business:contact_data:phone_number'), '+96170773067');
  assert.equal(mock.getMetaContent('name', 'twitter:site'), '@ONAlAAStore');
  assert.equal(mock.getMetaContent('name', 'twitter:creator'), '@ONAlAAStore');
  assert.equal(mock.getMetaContent('name', 'twitter:url'), 'https://onalaastore.com/');
  assert.equal(mock.getMetaContent('name', 'twitter:label1'), 'Featured Brands');
  assert.equal(mock.getMetaContent('name', 'twitter:label2'), 'Catalog & Delivery');

  // Navigating to checkout cleans up catalog Twitter labels and business contact metadata
  manager.updateForRoute({
    currentView: 'checkout',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeSettings: INITIAL_STORE_SETTINGS,
  });
  assert.equal(mock.getMetaContent('name', 'twitter:label1'), null);
  assert.equal(mock.getMetaContent('name', 'twitter:data1'), null);
  assert.equal(mock.getMetaContent('property', 'business:contact_data:locality'), null);
  assert.equal(mock.getMetaContent('property', 'og:see_also'), null);

  // Returning to brand filter injects tailored Twitter & OG metadata without duplicates
  manager.updateForRoute({
    currentView: 'products',
    selectedBrandName: 'Apple',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeSettings: INITIAL_STORE_SETTINGS,
  });
  assert.equal(mock.getMetaContent('name', 'twitter:label1'), 'Authorized Brand');
  assert.ok(mock.getMetaContent('name', 'twitter:data1')?.includes('Apple'));
  assert.equal(mock.countMetaTags('name', 'twitter:site'), 1);
  assert.equal(mock.countMetaTags('name', 'twitter:label1'), 1);

  // Verify SSR HTML injection emits every custom OpenGraph & Twitter tag cleanly with zero duplicates
  const homeSeo = buildRouteSeoMetadata({
    currentView: 'home',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin: 'https://onalaastore.com',
  });
  const baseHtml = `<!doctype html><html lang="en" dir="ltr"><head><title>Init</title><meta property="og:title" content="Init" /><meta name="twitter:site" content="@old" /></head><body></body></html>`;
  const ssrHtml = injectRouteSeoIntoHtml(
    baseHtml,
    homeSeo,
    { '@context': 'https://schema.org', '@graph': [] },
    'ON ALAA STORE',
    'en'
  );
  assert.match(ssrHtml, /<meta name="twitter:site" content="@ONAlAAStore" \/>/);
  assert.match(ssrHtml, /<meta name="twitter:creator" content="@ONAlAAStore" \/>/);
  assert.match(ssrHtml, /<meta name="twitter:url" content="https:\/\/onalaastore\.com\/" \/>/);
  assert.match(ssrHtml, /<meta name="twitter:label1" content="Featured Brands" \/>/);
  assert.match(ssrHtml, /<meta property="og:locale:alternate" content="ar_LB" \/>/);
  assert.match(ssrHtml, /<meta property="og:see_also" content="https:\/\/www\.instagram\.com\/onalaastore\.lb\/" \/>/);
  assert.match(ssrHtml, /<meta property="business:contact_data:locality" content="Chouf" \/>/);
  assert.equal((ssrHtml.match(/name="twitter:site"/g) || []).length, 1);
  assert.equal((ssrHtml.match(/property="og:title"/g) || []).length, 1);
});

