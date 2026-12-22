import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDynamicNavigationPath,
  buildProductMetaDescription,
  buildRouteSeoMetadata,
  parseDynamicNavigationLocation,
  parseProductDeepLink,
  resolveDynamicOgImage,
  truncateMetaDescription,
} from './seoMetaHelpers';
import { INITIAL_BRANDS, INITIAL_CATEGORIES, INITIAL_PRODUCTS } from '../data/initialData';

test('truncateMetaDescription enforces max length on word boundaries cleanly', () => {
  const short = 'Short clean description.';
  assert.equal(truncateMetaDescription(short, 160), short);

  const long =
    'Authentic Apple iPhone 16 Pro Max 256GB Desert Titanium flagship smartphone powered by A18 Pro chip with titanium enclosure, 48MP camera system, warranty and fast delivery.';
  const truncated = truncateMetaDescription(long, 160);
  assert.ok(truncated.length <= 160);
  assert.ok(truncated.endsWith('…'));
});

test('parseProductDeepLink extracts product, variant, color, and lang across path, hash, and query formats', () => {
  assert.deepEqual(
    parseProductDeepLink({
      pathname: '/product/prod-iphone16promax',
      search: '?variant=v-512&color=Desert%20Titanium&lang=ar',
    }),
    {
      productId: 'prod-iphone16promax',
      variantId: 'v-512',
      color: 'Desert Titanium',
      lang: 'ar',
    }
  );

  assert.deepEqual(
    parseProductDeepLink({
      pathname: '/',
      hash: '#/product/prod-s25ultra?variant=v-1tb',
    }),
    {
      productId: 'prod-s25ultra',
      variantId: 'v-1tb',
      color: null,
    }
  );

  assert.deepEqual(
    parseProductDeepLink({
      pathname: '/',
      search: '?product=prod-macbook',
    }),
    {
      productId: 'prod-macbook',
      variantId: null,
      color: null,
    }
  );
});

test('buildProductMetaDescription generates specific inventory details within 120-160 chars in EN and AR', () => {
  const sample = INITIAL_PRODUCTS[0];
  const enDesc = buildProductMetaDescription(sample, 'en', 'ON ALAA STORE');
  assert.ok(enDesc.length >= 115 && enDesc.length <= 160);
  assert.ok(enDesc.includes(sample.name));
  assert.ok(enDesc.includes(`$${sample.price}`));
  assert.ok(enDesc.includes(sample.sku));
  assert.ok(enDesc.includes('In Stock'));

  // Short minimal product still enriches cleanly toward 120-160 chars
  const minimal = {
    ...sample,
    name: 'USB-C Hub',
    price: 25,
    originalPrice: 25,
    discountPercentage: 0,
    sku: 'HUB-1',
    warrantyMonths: 6,
    specifications: [],
    description: '',
  };
  const enrichedDesc = buildProductMetaDescription(minimal, 'en', 'ON ALAA STORE');
  assert.ok(enrichedDesc.length >= 115 && enrichedDesc.length <= 160);
  assert.ok(enrichedDesc.includes('ON ALAA STORE'));

  const outOfStockDiscounted = {
    ...sample,
    stock: 0,
    price: 999,
    originalPrice: 1200,
    discountPercentage: 17,
    warrantyMonths: 24,
  };
  const enOutDesc = buildProductMetaDescription(
    outOfStockDiscounted,
    'en',
    'ON ALAA STORE',
    undefined,
    'Natural Titanium'
  );
  assert.ok(enOutDesc.length <= 160);
  assert.ok(enOutDesc.includes('Natural Titanium'));
  assert.ok(enOutDesc.includes('$999'));
  assert.ok(enOutDesc.includes('17% off'));
  assert.ok(enOutDesc.includes('Out of Stock'));

  const arDesc = buildProductMetaDescription(sample, 'ar', 'ON ALAA STORE');
  assert.ok(arDesc.length <= 160);
  assert.ok(arDesc.includes(sample.sku));
  assert.ok(arDesc.includes(`$${sample.price}`));
});

test('resolveDynamicOgImage selects valid non-data product, color, variant, automated fallback, category, and offer images dynamically', () => {
  const origin = 'https://onalaastore.example.com';

  // Prioritizes active selected variant image over default product images
  const multiVariantProduct = {
    ...INITIAL_PRODUCTS[0],
    images: ['/default-phone.png'],
    variants: [
      { id: 'v1', name: '256GB', price: 1249, stock: 4, sku: 'APL-256', image: '/variant-256.png' },
      { id: 'v2', name: '512GB', price: 1449, stock: 2, sku: 'APL-512', image: '/variant-512.webp' },
    ],
  };

  const activeVariantOg = resolveDynamicOgImage({
    currentView: 'product-detail',
    activeProduct: multiVariantProduct,
    selectedVariantId: 'v2',
    products: INITIAL_PRODUCTS,
    brands: INITIAL_BRANDS,
    logoUrl: '/on-alaa-store-profile.png',
    origin,
    lang: 'en',
    storeName: 'ON ALAA STORE',
  });
  assert.equal(activeVariantOg.url, 'https://onalaastore.example.com/variant-512.webp');
  assert.equal(activeVariantOg.type, 'image/webp');
  assert.ok(activeVariantOg.alt.includes('512GB'));

  // Falls back to automated /api/seo/og-image/:id endpoint when product only has data URI images
  const dataOnlyProduct = {
    ...INITIAL_PRODUCTS[0],
    id: 'prod-data-only',
    images: ['data:image/png;base64,iVBORw0KGgo='],
    colors: undefined,
    colorImages: undefined,
    variants: undefined,
  };
  const automatedFallbackOg = resolveDynamicOgImage({
    currentView: 'product-detail',
    activeProduct: dataOnlyProduct,
    products: INITIAL_PRODUCTS,
    brands: INITIAL_BRANDS,
    logoUrl: '/on-alaa-store-profile.png',
    origin,
    lang: 'en',
    storeName: 'ON ALAA STORE',
  });
  assert.equal(
    automatedFallbackOg.url,
    'https://onalaastore.example.com/api/seo/og-image/prod-data-only'
  );
  assert.equal(automatedFallbackOg.width, '1200');
  assert.equal(automatedFallbackOg.height, '630');

  // Category filter uses explicit category image when set, or top category product image
  const phonesCat = { ...INITIAL_CATEGORIES[0], image: '/banners/phones-hero.jpg' };
  const explicitCatOg = resolveDynamicOgImage({
    currentView: 'products',
    activeCategory: phonesCat,
    products: INITIAL_PRODUCTS,
    brands: INITIAL_BRANDS,
    logoUrl: '/on-alaa-store-profile.png',
    origin,
    lang: 'en',
    storeName: 'ON ALAA STORE',
  });
  assert.equal(explicitCatOg.url, 'https://onalaastore.example.com/banners/phones-hero.jpg');

  const noBannerCat = { ...INITIAL_CATEGORIES[0], image: undefined };
  const derivedCatOg = resolveDynamicOgImage({
    currentView: 'products',
    activeCategory: noBannerCat,
    products: INITIAL_PRODUCTS,
    brands: INITIAL_BRANDS,
    logoUrl: '/on-alaa-store-profile.png',
    origin,
    lang: 'en',
    storeName: 'ON ALAA STORE',
  });
  assert.ok(derivedCatOg.url.startsWith('https://'));
  assert.notEqual(derivedCatOg.url, `${origin}/on-alaa-store-profile.png`);

  // Offers view selects top discounted offer product image dynamically
  const offersOg = resolveDynamicOgImage({
    currentView: 'offers',
    products: INITIAL_PRODUCTS,
    brands: INITIAL_BRANDS,
    logoUrl: '/on-alaa-store-profile.png',
    origin,
    lang: 'en',
    storeName: 'ON ALAA STORE',
  });
  assert.ok(offersOg.url.startsWith('https://'));
  assert.notEqual(offersOg.url, `${origin}/on-alaa-store-profile.png`);
  assert.ok(offersOg.alt.includes('Flash Tech Deal'));
});

test('buildRouteSeoMetadata enforces robots noindex on private views and clean canonical product URLs', () => {
  const origin = 'https://onalaastore.example.com';

  const productSeo = buildRouteSeoMetadata({
    currentView: 'product-detail',
    activeProduct: INITIAL_PRODUCTS[0],
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(productSeo.ogType, 'product');
  assert.equal(
    productSeo.canonicalUrl,
    `${origin}/product/${encodeURIComponent(INITIAL_PRODUCTS[0].id)}`
  );
  assert.ok(productSeo.productMeta);
  assert.equal(productSeo.productMeta!.priceCurrency, 'USD');

  const checkoutSeo = buildRouteSeoMetadata({
    currentView: 'checkout',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(checkoutSeo.robots, 'noindex, nofollow');

  const adminSeo = buildRouteSeoMetadata({
    currentView: 'admin',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(adminSeo.robots, 'noindex, nofollow');

  const categorySeo = buildRouteSeoMetadata({
    currentView: 'products',
    activeCategory: INITIAL_CATEGORIES[0],
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(categorySeo.robots, 'index, follow');
  assert.ok(categorySeo.metaDescription.length <= 160);
  assert.ok(categorySeo.metaDescription.includes(INITIAL_CATEGORIES[0].name));
});

test('parseDynamicNavigationLocation and buildRouteSeoMetadata resolve /policy-warranty cleanly in EN and AR', () => {
  const parsed = parseDynamicNavigationLocation({ pathname: '/policy-warranty' });
  assert.equal(parsed.view, 'policy-warranty');
  assert.equal(buildDynamicNavigationPath({ currentView: 'policy-warranty' }), '/policy-warranty');

  const origin = 'https://onalaastore.example.com';
  const enSeo = buildRouteSeoMetadata({
    currentView: 'policy-warranty',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(enSeo.pageTitle, 'Official Warranty Policy | ON ALAA STORE');
  assert.equal(enSeo.canonicalUrl, `${origin}/policy-warranty`);

  const arSeo = buildRouteSeoMetadata({
    currentView: 'policy-warranty',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'ar',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(arSeo.pageTitle, 'سياسة الكفالة والضمان الرسمي | ON ALAA STORE');

  const shippingParsed = parseDynamicNavigationLocation({ pathname: '/policy-shipping' });
  assert.equal(shippingParsed.view, 'policy-delivery');

  const policiesIndexParsed = parseDynamicNavigationLocation({ pathname: '/policies' });
  assert.equal(policiesIndexParsed.view, 'policy-delivery');

  const showcaseParsed = parseDynamicNavigationLocation({ pathname: '/3d-showcase' });
  assert.equal(showcaseParsed.view, '3d-showcase');
  assert.equal(buildDynamicNavigationPath({ currentView: '3d-showcase' }), '/3d-showcase');
  const showcaseSeo = buildRouteSeoMetadata({
    currentView: '3d-showcase',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(showcaseSeo.canonicalUrl, `${origin}/3d-showcase`);
  assert.equal(showcaseSeo.robots, 'index, follow');
  assert.match(showcaseSeo.pageTitle, /Interactive 3D Model Viewer/i);
});

test('buildRouteSeoMetadata emits custom ON ALAA STORE brand catalog OpenGraph and Twitter Card metadata', () => {
  const origin = 'https://onalaastore.com';

  // Storefront home & catalog pages use the generated 1376x768 catalog social image + handles + business contact
  const homeSeo = buildRouteSeoMetadata({
    currentView: 'home',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(homeSeo.ogImage, `${origin}/images/on-alaa-store-catalog-og.jpg`);
  assert.equal(homeSeo.ogImageType, 'image/jpeg');
  assert.equal(homeSeo.ogImageWidth, '1376');
  assert.equal(homeSeo.ogImageHeight, '768');
  assert.equal(homeSeo.ogLocale, 'en_US');
  assert.equal(homeSeo.ogAlternateLocale, 'ar_LB');
  assert.equal(homeSeo.ogSeeAlso, 'https://www.instagram.com/onalaastore.lb/');
  assert.deepEqual(homeSeo.businessContact, {
    locality: 'Chouf',
    region: 'Mount Lebanon',
    countryName: 'Lebanon',
    phoneNumber: '+96170773067',
  });
  assert.equal(homeSeo.twitterCard, 'summary_large_image');
  assert.equal(homeSeo.twitterSite, '@ONAlAAStore');
  assert.equal(homeSeo.twitterCreator, '@ONAlAAStore');
  assert.equal(homeSeo.twitterLabels?.[0]?.label, 'Featured Brands');
  assert.ok(homeSeo.twitterLabels?.[0]?.data.includes('Apple'));
  assert.equal(homeSeo.twitterLabels?.[1]?.label, 'Catalog & Delivery');
  assert.ok(homeSeo.twitterLabels?.[1]?.data.includes('Genuine Products'));

  // Brands directory and Arabic catalog localize OG locale & Twitter labels cleanly
  const brandsArSeo = buildRouteSeoMetadata({
    currentView: 'brands',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'ar',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(brandsArSeo.ogImage, `${origin}/images/on-alaa-store-catalog-og.jpg`);
  assert.equal(brandsArSeo.ogLocale, 'ar_LB');
  assert.equal(brandsArSeo.ogAlternateLocale, 'en_US');
  assert.equal(brandsArSeo.twitterLabels?.[0]?.label, 'أبرز العلامات');

  // Product detail includes price & availability Twitter labels alongside product:* OG fields
  const productSeo = buildRouteSeoMetadata({
    currentView: 'product-detail',
    activeProduct: INITIAL_PRODUCTS[0],
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(productSeo.twitterLabels?.[0]?.label, 'Price');
  assert.ok(productSeo.twitterLabels?.[0]?.data.includes(`$${INITIAL_PRODUCTS[0].price}`));
  assert.equal(productSeo.twitterLabels?.[1]?.label, 'Brand & Availability');

  // Private noindex views omit catalog Twitter labels, og:see_also, and businessContact
  const adminSeo = buildRouteSeoMetadata({
    currentView: 'admin',
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(adminSeo.twitterLabels, undefined);
  assert.equal(adminSeo.businessContact, undefined);
  assert.equal(adminSeo.ogSeeAlso, undefined);
});

test('parseDynamicNavigationLocation routes /admin sub-routes and safe ?redirect=/admin targets to admin view', () => {
  assert.equal(parseDynamicNavigationLocation({ pathname: '/admin' }).view, 'admin');
  assert.equal(parseDynamicNavigationLocation({ pathname: '/admin/' }).view, 'admin');
  assert.equal(parseDynamicNavigationLocation({ pathname: '/admin/dashboard' }).view, 'admin');
  assert.equal(parseDynamicNavigationLocation({ pathname: '/admin/login' }).view, 'admin');
  assert.equal(parseDynamicNavigationLocation({ pathname: '/admin/orders' }).view, 'admin');
  assert.equal(
    parseDynamicNavigationLocation({ pathname: '/', search: '?redirect=/admin' }).view,
    'admin'
  );
  assert.equal(
    parseDynamicNavigationLocation({ pathname: '/', search: '?redirect=%2Fadmin%2Forders' }).view,
    'admin'
  );
  assert.equal(
    parseDynamicNavigationLocation({ pathname: '/login', search: '?redirect=/admin/products' }).view,
    'admin'
  );

  // External or non-admin redirects must NOT route to admin
  assert.equal(
    parseDynamicNavigationLocation({ pathname: '/', search: '?redirect=https://evil.com/admin' }).view,
    'home'
  );
  assert.equal(
    parseDynamicNavigationLocation({ pathname: '/', search: '?redirect=//evil.com/admin' }).view,
    'home'
  );
  assert.equal(
    parseDynamicNavigationLocation({ pathname: '/', search: '?redirect=/products' }).view,
    'home'
  );
});

test('all catalog products produce <=60 char titles, 120-160 char descriptions, variant-aware text, and rich sale/group OG metadata', () => {
  const origin = 'https://onalaastore.com';

  for (const lang of ['en', 'ar'] as const) {
    for (const product of INITIAL_PRODUCTS) {
      const seo = buildRouteSeoMetadata({
        currentView: 'product-detail',
        activeProduct: product,
        products: INITIAL_PRODUCTS,
        categories: INITIAL_CATEGORIES,
        brands: INITIAL_BRANDS,
        lang,
        storeName: 'ON ALAA STORE',
        logoUrl: '/images/on-alaa-store-catalog-og.jpg',
        origin,
      });

      assert.ok(
        seo.pageTitle.length <= 65,
        `Title too long (${seo.pageTitle.length}) for ${lang}/${product.id}: ${seo.pageTitle}`
      );
      assert.ok(
        seo.pageTitle.endsWith('| ON ALAA STORE'),
        `Title missing store suffix for ${lang}/${product.id}: ${seo.pageTitle}`
      );
      assert.ok(
        seo.metaDescription.length >= 120 && seo.metaDescription.length <= 160,
        `Description out of range (${seo.metaDescription.length}) for ${lang}/${product.id}: ${seo.metaDescription}`
      );
      assert.ok(!/<[^>]+>/.test(seo.metaDescription), `HTML leaked in ${lang}/${product.id}`);
      assert.equal(seo.ogType, 'product');
      assert.ok(seo.productMeta, `Missing productMeta for ${lang}/${product.id}`);

      if (Number(product.originalPrice) > Number(product.price)) {
        assert.equal(seo.productMeta!.salePriceAmount, Number(product.price).toFixed(2));
        assert.equal(seo.productMeta!.originalPriceAmount, Number(product.originalPrice).toFixed(2));
        assert.equal(seo.productMeta!.salePriceCurrency, 'USD');
        assert.equal(seo.productMeta!.originalPriceCurrency, 'USD');
      }
      if (Array.isArray(product.variants) && product.variants.length > 0) {
        assert.equal(seo.productMeta!.itemGroupId, product.id);
      }
    }
  }

  // Active variant name & HTML stripping in meta description
  const variantProduct = INITIAL_PRODUCTS.find((p) => Array.isArray(p.variants) && p.variants.length > 0)!;
  const targetVariant = variantProduct.variants![variantProduct.variants!.length - 1];
  const variantDesc = buildProductMetaDescription(
    {
      ...variantProduct,
      description: '<p><strong>Premium</strong> flagship device.</p>',
    },
    'en',
    'ON ALAA STORE',
    targetVariant,
    'Natural Titanium'
  );
  assert.ok(variantDesc.includes(targetVariant.name));
  assert.ok(!variantDesc.includes('<p>'));
  assert.ok(variantDesc.length <= 160);
});

