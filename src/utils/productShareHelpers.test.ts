import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProductShareMetadata,
  buildProductShareUrl,
  clearPreparedShareImageCache,
  fetchProductShareImageFile,
  sanitizeShareFilename,
  shareProductWithWebShareApi,
} from './productShareHelpers';
import { INITIAL_PRODUCTS } from '../data/initialData';
import { Product } from '../types';

const SAMPLE_PRODUCT: Product = {
  ...INITIAL_PRODUCTS[0],
  id: 'prod-share-test',
  name: 'Samsung Galaxy Z Fold 8',
  nameAr: 'سامسونج جالاكسي Z فولد 8',
  brand: 'Samsung',
  price: 1680,
  images: ['/images/tecno_spark_black_1795262250150.jpg'],
  colors: [
    {
      id: 'c-graphite',
      name: 'Graphite',
      imageUrl: '/images/tecno_spark_gray_1795262247676.jpg',
      priceAdjustment: 20,
    },
  ],
  variants: [
    {
      id: 'var-512',
      name: '512GB',
      sku: 'OAA-FOLD8-512',
      price: 1820,
      stock: 4,
    },
  ],
};

test('buildProductShareUrl generates canonical product deep-link with variant and color', () => {
  assert.equal(
    buildProductShareUrl('https://onalaastore.com/', 'prod-share-test'),
    'https://onalaastore.com/product/prod-share-test'
  );
  assert.equal(
    buildProductShareUrl('https://onalaastore.com/', 'prod-share-test', {
      variantId: 'var-512',
      color: 'Graphite',
    }),
    'https://onalaastore.com/product/prod-share-test?variant=var-512&color=Graphite'
  );
});

test('buildProductShareMetadata builds localized English & Arabic name, caption, URL, and absolute imageUrl', () => {
  const enMeta = buildProductShareMetadata(SAMPLE_PRODUCT, {
    origin: 'https://onalaastore.com',
    lang: 'en',
    storeName: 'ON ALAA STORE',
    activePrice: 1840,
    selectedVariant: SAMPLE_PRODUCT.variants![0],
    selectedColor: 'Graphite',
    selectedCapacity: '512GB',
    activeImageUrl: '/images/tecno_spark_gray_1795262247676.jpg',
  });

  assert.equal(enMeta.title, 'Samsung Galaxy Z Fold 8');
  assert.equal(
    enMeta.text,
    'Samsung Galaxy Z Fold 8 (512GB · Graphite) — $1840 at ON ALAA STORE'
  );
  assert.equal(
    enMeta.url,
    'https://onalaastore.com/product/prod-share-test?variant=var-512&color=Graphite'
  );
  assert.equal(
    enMeta.imageUrl,
    'https://onalaastore.com/images/tecno_spark_gray_1795262247676.jpg'
  );

  const arMeta = buildProductShareMetadata(SAMPLE_PRODUCT, {
    origin: 'https://onalaastore.com',
    lang: 'ar',
    storeName: 'ON ALAA STORE',
    activePrice: 1680,
  });
  assert.equal(arMeta.title, 'سامسونج جالاكسي Z فولد 8');
  assert.ok(arMeta.text.includes('سامسونج جالاكسي Z فولد 8'));
});

test('sanitizeShareFilename formats clean slug and extension', () => {
  assert.equal(
    sanitizeShareFilename('Samsung Galaxy Z Fold 8!', 'image/jpeg'),
    'samsung-galaxy-z-fold-8.jpg'
  );
  assert.equal(sanitizeShareFilename('iPhone 17', 'image/webp'), 'iphone-17.webp');
});

test('fetchProductShareImageFile converts fetched raster blob and base64 data URI to File cleanly', async () => {
  clearPreparedShareImageCache();
  const tinyPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  const dataFile = await fetchProductShareImageFile(
    `data:image/png;base64,${tinyPngBase64}`,
    'Test Phone'
  );
  assert.ok(dataFile);
  assert.equal(dataFile!.name, 'test-phone.png');
  assert.equal(dataFile!.type, 'image/png');
  assert.ok(dataFile!.size > 0);

  const fetchedFile = await fetchProductShareImageFile(
    'https://onalaastore.com/images/tecno_spark_black_1795262250150.jpg',
    'Tecno Spark 50C',
    async () =>
      new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      })
  );
  assert.ok(fetchedFile);
  assert.equal(fetchedFile!.name, 'tecno-spark-50c.jpg');
  assert.equal(fetchedFile!.type, 'image/jpeg');

  // Rejects non-raster SVG responses cleanly
  const svgFile = await fetchProductShareImageFile(
    'https://onalaastore.com/api/seo/og-image/123',
    'Vector Card',
    async () =>
      new Response('<svg></svg>', {
        status: 200,
        headers: { 'content-type': 'image/svg+xml' },
      })
  );
  assert.equal(svgFile, null);
});

test('shareProductWithWebShareApi shares product URL, name, and image File when canShare allows files', async () => {
  clearPreparedShareImageCache();
  const sharedPayloads: ShareData[] = [];

  const outcome = await shareProductWithWebShareApi(
    SAMPLE_PRODUCT,
    {
      origin: 'https://onalaastore.com',
      lang: 'en',
      storeName: 'ON ALAA STORE',
      activePrice: 1840,
      selectedVariant: SAMPLE_PRODUCT.variants![0],
      selectedColor: 'Graphite',
      selectedCapacity: '512GB',
    },
    {
      fetchImpl: async () =>
        new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { 'content-type': 'image/jpeg' },
        }),
      navigatorObj: {
        canShare: (data?: ShareData) => Boolean(data?.files && data.files.length === 1),
        share: async (data: ShareData) => {
          sharedPayloads.push(data);
        },
      },
    }
  );

  assert.equal(outcome.status, 'shared-with-image');
  assert.equal(outcome.sharedImage, true);
  assert.equal(sharedPayloads.length, 1);
  assert.equal(sharedPayloads[0].title, 'Samsung Galaxy Z Fold 8');
  assert.equal(
    sharedPayloads[0].url,
    'https://onalaastore.com/product/prod-share-test?variant=var-512&color=Graphite'
  );
  assert.ok(Array.isArray(sharedPayloads[0].files));
  assert.equal(sharedPayloads[0].files!.length, 1);
  assert.equal(sharedPayloads[0].files![0].type, 'image/jpeg');
});

test('shareProductWithWebShareApi falls back to link-only Web Share, handles cancellation, and falls back to clipboard on desktop', async () => {
  clearPreparedShareImageCache();
  const sharedPayloads: ShareData[] = [];

  // 1. canShare returns false for files -> falls back to { title, text, url }
  const linkOutcome = await shareProductWithWebShareApi(
    SAMPLE_PRODUCT,
    { origin: 'https://onalaastore.com', lang: 'en' },
    {
      fetchImpl: async () =>
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { 'content-type': 'image/png' },
        }),
      navigatorObj: {
        canShare: () => false,
        share: async (data: ShareData) => {
          sharedPayloads.push(data);
        },
      },
    }
  );
  assert.equal(linkOutcome.status, 'shared-link');
  assert.equal(linkOutcome.sharedImage, false);
  assert.equal(sharedPayloads[0].files, undefined);

  // 2. AbortError from user dismissing native share dialog -> cancelled without copying
  let clipboardCalledOnCancel = false;
  const abortOutcome = await shareProductWithWebShareApi(
    SAMPLE_PRODUCT,
    { origin: 'https://onalaastore.com', lang: 'en' },
    {
      navigatorObj: {
        share: async () => {
          const err = new Error('Share canceled');
          err.name = 'AbortError';
          throw err;
        },
        clipboard: {
          writeText: async () => {
            clipboardCalledOnCancel = true;
          },
        },
      },
    }
  );
  assert.equal(abortOutcome.status, 'cancelled');
  assert.equal(clipboardCalledOnCancel, false);

  // 3. Desktop browser without navigator.share -> copies URL via clipboard
  let copiedUrl = '';
  const copyOutcome = await shareProductWithWebShareApi(
    SAMPLE_PRODUCT,
    { origin: 'https://onalaastore.com', lang: 'en' },
    {
      navigatorObj: {
        clipboard: {
          writeText: async (txt: string) => {
            copiedUrl = txt;
          },
        },
      },
    }
  );
  assert.equal(copyOutcome.status, 'copied');
  assert.equal(copiedUrl, 'https://onalaastore.com/product/prod-share-test');
});
