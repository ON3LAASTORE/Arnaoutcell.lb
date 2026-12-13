import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOUR_K_MAX_WIDTH,
  FOUR_K_MAX_HEIGHT,
  DEFAULT_FULL_RES_FALLBACK_IMAGE,
  resolveFullResolutionImageUrl,
  resolveSafeLocalImageUrl,
  stripRestrictiveImageAttributes,
  preserveDimensionsUpToFourK,
} from './imageResolutionHelpers';

test('4K constants and default local studio fallback match local image assets', () => {
  assert.equal(FOUR_K_MAX_WIDTH, 3840);
  assert.equal(FOUR_K_MAX_HEIGHT, 2160);
  assert.equal(
    DEFAULT_FULL_RES_FALLBACK_IMAGE,
    '/images/flagship_phone_studio_1796822590299.jpg'
  );
});

test('resolveFullResolutionImageUrl rejects external browser/web URLs and resolves local paths cleanly', () => {
  assert.equal(
    resolveFullResolutionImageUrl(
      'https://images.unsplash.com/photo-1695048133142-1a20484d2569?w=800&auto=format&fit=crop&q=80'
    ),
    ''
  );
  assert.equal(
    resolveFullResolutionImageUrl('https://cdn.example.com/hero.png?version=2'),
    ''
  );
  assert.equal(
    resolveFullResolutionImageUrl('//cdn.example.com/hero.png'),
    ''
  );
  assert.equal(
    resolveSafeLocalImageUrl('https://images.unsplash.com/photo-1695048133142-1a20484d2569', 'Laptops'),
    '/images/pro_laptop_studio_1796822590428.jpg'
  );
  assert.equal(
    resolveSafeLocalImageUrl('https://cdn.example.com/hero.png', 'Smartphones'),
    '/images/flagship_phone_studio_1796822590299.jpg'
  );
});

test('resolveFullResolutionImageUrl preserves data URLs, blob URLs, uploaded media paths, and local assets', () => {
  assert.equal(
    resolveFullResolutionImageUrl('/on-alaa-store-profile.png'),
    '/on-alaa-store-profile.png'
  );
  assert.equal(
    resolveFullResolutionImageUrl('/api/catalog/media/prod-img-123.webp'),
    '/api/catalog/media/prod-img-123.webp'
  );
  assert.equal(
    resolveFullResolutionImageUrl('data:image/png;base64,abc123'),
    'data:image/png;base64,abc123'
  );
  // Mislabelled AVIF payload (ftypavif) under image/png header gets normalized to image/avif
  assert.equal(
    resolveFullResolutionImageUrl('data:image/png;base64,AAAAGGZ0eXBhdmlmAAAAAGF2aWZtaWYx'),
    'data:image/avif;base64,AAAAGGZ0eXBhdmlmAAAAAGF2aWZtaWYx'
  );
  // Mislabelled JPEG payload under image/png header gets normalized to image/jpeg
  assert.equal(
    resolveFullResolutionImageUrl('data:image/png;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/'),
    'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/'
  );
  assert.equal(
    resolveFullResolutionImageUrl(
      'https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0031383285.firebasestorage.app/o/products%2Fprod-123%2Fphoto.webp?alt=media&token=abc'
    ),
    'https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0031383285.firebasestorage.app/o/products%2Fprod-123%2Fphoto.webp?alt=media&token=abc'
  );
  assert.equal(
    resolveFullResolutionImageUrl('blob:http://localhost:3000/abc-123'),
    'blob:http://localhost:3000/abc-123'
  );
  assert.equal(resolveFullResolutionImageUrl('   '), '');
  assert.equal(resolveFullResolutionImageUrl(null), '');
});

test('stripRestrictiveImageAttributes removes srcSet, srcset, and sizes while keeping valid props', () => {
  const input = {
    srcSet: 'small.jpg 400w, medium.jpg 800w',
    srcset: 'thumb.jpg 200w',
    sizes: '(max-width: 600px) 100vw, 500px',
    referrerPolicy: 'no-referrer',
    id: 'product-hero',
  };

  const result = stripRestrictiveImageAttributes(input);
  assert.equal('srcSet' in result, false);
  assert.equal('srcset' in result, false);
  assert.equal('sizes' in result, false);
  assert.equal(result.referrerPolicy, 'no-referrer');
  assert.equal(result.id, 'product-hero');
});

test('preserveDimensionsUpToFourK never downscales images at or below 3840x2160', () => {
  assert.deepEqual(preserveDimensionsUpToFourK(3840, 2160), { width: 3840, height: 2160 });
  assert.deepEqual(preserveDimensionsUpToFourK(1920, 1080), { width: 1920, height: 1080 });
  assert.deepEqual(preserveDimensionsUpToFourK(1254, 1254), { width: 1254, height: 1254 });
  // Only scales proportionally if exceeding 4K bounds
  assert.deepEqual(preserveDimensionsUpToFourK(7680, 4320), { width: 3840, height: 2160 });
});
