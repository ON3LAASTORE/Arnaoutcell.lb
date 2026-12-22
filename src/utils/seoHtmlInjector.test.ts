import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractInlineProductDataImage,
  generateProductOgSvgCard,
  injectRouteSeoIntoHtml,
} from './seoHtmlInjector';
import { buildRouteSeoMetadata } from './seoMetaHelpers';
import { buildStructuredDataGraph } from './seoSchemaHelpers';
import { INITIAL_BRANDS, INITIAL_CATEGORIES, INITIAL_PRODUCTS, INITIAL_STORE_SETTINGS } from '../data/initialData';

const SAMPLE_HTML_TEMPLATE = `<!doctype html>
<html lang="en" dir="ltr">
  <head>
    <meta charset="UTF-8" />
    <meta name="robots" content="index, follow" />
    <meta http-equiv="content-language" content="en" />
    <title>Default Store Title</title>
    <meta name="description" content="Default store description" />
    <meta property="og:title" content="Default OG Title" />
    <meta property="og:description" content="Default OG Desc" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="https://example.com/" />
    <meta property="og:image" content="https://example.com/default.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="canonical" href="https://example.com/" />
    <script id="schema-structured-data" type="application/ld+json">{}</script>
  </head>
  <body><div id="root"></div></body>
</html>`;

test('injectRouteSeoIntoHtml injects product meta description, OG image, canonical URL, product:* tags, and escapes XSS cleanly', () => {
  const origin = 'https://onalaastore.example.com';
  const customProduct = {
    ...INITIAL_PRODUCTS[0],
    name: 'Apple "Pro" <Phone> 16',
    description: 'Flagship phone </script><script>alert(1)</script> with ProMotion display.',
    images: ['/images/flagship_phone_studio_1796822590299.jpg'],
    colorImages: undefined,
    variants: undefined,
  };

  const seo = buildRouteSeoMetadata({
    currentView: 'product-detail',
    activeProduct: customProduct,
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });

  const graph = buildStructuredDataGraph({
    currentView: 'product-detail',
    activeProduct: customProduct,
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    lang: 'en',
    storeSettings: INITIAL_STORE_SETTINGS,
    origin,
    metaDescription: seo.metaDescription,
    canonicalUrl: seo.canonicalUrl,
    logoUrl: '/on-alaa-store-profile.png',
  });

  const rendered = injectRouteSeoIntoHtml(
    SAMPLE_HTML_TEMPLATE,
    seo,
    graph,
    'ON ALAA STORE',
    'en'
  );

  assert.ok(rendered.includes('<title>Apple &quot;Pro&quot; &lt;Phone&gt; 16') || rendered.includes('<title>Apple "Pro" &lt;Phone&gt; 16'));
  assert.ok(!rendered.includes('<script>alert(1)</script>'));
  assert.ok(rendered.includes('<meta property="og:type" content="product" />'));
  assert.ok(
    rendered.includes(`<meta property="og:image" content="${origin}/images/flagship_phone_studio_1796822590299.jpg" />`)
  );
  assert.ok(
    rendered.includes(`<meta property="og:image:secure_url" content="${origin}/images/flagship_phone_studio_1796822590299.jpg" />`)
  );
  assert.ok(
    rendered.includes(`<link rel="canonical" href="${origin}/product/${encodeURIComponent(customProduct.id)}" />`)
  );
  assert.ok(rendered.includes('<meta property="product:price:amount"'));
  assert.ok(rendered.includes('<meta property="product:price:currency" content="USD" />'));
  if (Number(customProduct.originalPrice) > Number(customProduct.price)) {
    assert.ok(rendered.includes('<meta property="product:sale_price:amount"'));
    assert.ok(rendered.includes('<meta property="product:original_price:amount"'));
  }
  assert.ok(rendered.includes('<meta property="product:availability" content="in stock" />'));
  assert.ok(rendered.includes(`<meta name="twitter:image" content="${origin}/images/flagship_phone_studio_1796822590299.jpg" />`));
  assert.ok(rendered.includes('"@type":"Product"'));
  assert.ok(rendered.includes('<script id="product-json-ld-schema" type="application/ld+json">'));
  assert.ok(rendered.includes('<script id="product-breadcrumb-json-ld-schema" type="application/ld+json">'));
  assert.ok(rendered.includes('"@type":"BreadcrumbList"'));
  assert.ok(rendered.includes('"@context":"https://schema.org"'));

  // External image URLs are blocked and fall back to the store's own local OG image endpoint
  const externalImgSeo = buildRouteSeoMetadata({
    currentView: 'product-detail',
    activeProduct: {
      ...customProduct,
      images: ['https://cdn.example.com/products/iphone16.webp'],
    },
    products: INITIAL_PRODUCTS,
    categories: INITIAL_CATEGORIES,
    brands: INITIAL_BRANDS,
    lang: 'en',
    storeName: 'ON ALAA STORE',
    logoUrl: '/on-alaa-store-profile.png',
    origin,
  });
  assert.equal(
    externalImgSeo.ogImage,
    `${origin}/api/seo/og-image/${encodeURIComponent(customProduct.id)}`
  );

  // Navigating back to home removes stale product:* tags and standalone product JSON-LD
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
  const homeHtml = injectRouteSeoIntoHtml(rendered, homeSeo, {}, 'ON ALAA STORE', 'en');
  assert.ok(homeHtml.includes('<meta property="og:type" content="website" />'));
  assert.ok(!homeHtml.includes('product:price:amount'));
  assert.ok(!homeHtml.includes('product:sale_price:amount'));
  assert.ok(!homeHtml.includes('product:original_price:amount'));
  assert.ok(!homeHtml.includes('product:item_group_id'));
  assert.ok(!homeHtml.includes('product:availability'));
  assert.ok(!homeHtml.includes('id="product-json-ld-schema"'));
  assert.ok(!homeHtml.includes('id="product-breadcrumb-json-ld-schema"'));
});

test('extractInlineProductDataImage decodes base64 data URI photos cleanly and returns null when absent', () => {
  const tinyPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  const productWithDataUri = {
    ...INITIAL_PRODUCTS[0],
    images: [`data:image/png;base64,${tinyPngBase64}`],
    colorImages: undefined,
    variants: undefined,
  };

  const extracted = extractInlineProductDataImage(productWithDataUri);
  assert.ok(extracted);
  assert.equal(extracted!.mimeType, 'image/png');
  assert.ok(extracted!.buffer.length > 0);
  // PNG magic header bytes: 89 50 4E 47
  assert.equal(extracted!.buffer[0], 0x89);
  assert.equal(extracted!.buffer[1], 0x50);

  const withoutDataUri = {
    ...INITIAL_PRODUCTS[0],
    images: ['https://cdn.example.com/photo.jpg'],
    colorImages: undefined,
    variants: undefined,
  };
  assert.equal(extractInlineProductDataImage(withoutDataUri), null);
});

test('generateProductOgSvgCard renders a 1200x630 SVG social card with product details and escapes XML entities', () => {
  const sample = {
    ...INITIAL_PRODUCTS[0],
    name: 'Samsung & Apple <Adapter>',
    sku: 'SKU-TEST-99',
  };
  const svg = generateProductOgSvgCard(sample, 'ON ALAA STORE', 'en');
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('width="1200" height="630"'));
  assert.ok(svg.includes('ON ALAA STORE'));
  assert.ok(svg.includes('Samsung &amp; Apple &lt;Adapter&gt;'));
  assert.ok(svg.includes('SKU: SKU-TEST-99'));
  assert.ok(svg.includes(`$${sample.price} USD`));
});
