import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateImageFile,
  formatFileSize,
  PRODUCT_UPLOAD_MAX_IMAGE_SIZE,
} from './imageUploadHelpers';

test('validateImageFile accepts valid JPEG image under 2MB', () => {
  const file = { size: 1024 * 500, type: 'image/jpeg', name: 'product.jpg' };
  const result = validateImageFile(file);
  assert.equal(result.valid, true);
  assert.equal(result.error, undefined);
});

test('validateImageFile accepts PNG and WebP images', () => {
  const png = { size: 1024 * 1024, type: 'image/png', name: 'item.png' };
  assert.equal(validateImageFile(png).valid, true);

  const webp = { size: 800 * 1024, type: 'image/webp', name: 'item.webp' };
  assert.equal(validateImageFile(webp).valid, true);
});

test('validateImageFile accepts larger 25MB product photo and rejects 31MB when PRODUCT_UPLOAD_MAX_IMAGE_SIZE (30MB) is passed', () => {
  assert.equal(PRODUCT_UPLOAD_MAX_IMAGE_SIZE, 30 * 1024 * 1024);
  const photo = { size: 25 * 1024 * 1024, type: 'image/jpeg', name: 'earbuds.jpg' };
  assert.equal(validateImageFile(photo, PRODUCT_UPLOAD_MAX_IMAGE_SIZE).valid, true);

  const oversized = { size: 31 * 1024 * 1024, type: 'image/jpeg', name: 'huge.jpg' };
  const result = validateImageFile(oversized, PRODUCT_UPLOAD_MAX_IMAGE_SIZE);
  assert.equal(result.valid, false);
  assert.ok(result.error?.includes('exceeds 30MB limit'));
});

test('validateImageFile rejects zero-byte empty files and supports extension fallback for blank MIME type', () => {
  assert.equal(
    validateImageFile({ size: 0, type: 'image/png', name: 'empty.png' }, PRODUCT_UPLOAD_MAX_IMAGE_SIZE).valid,
    false
  );
  assert.equal(
    validateImageFile({ size: 2048, type: '', name: 'earbuds.webp' }, PRODUCT_UPLOAD_MAX_IMAGE_SIZE).valid,
    true
  );
  assert.equal(
    validateImageFile({ size: 2048, type: '', name: 'script.exe' }, PRODUCT_UPLOAD_MAX_IMAGE_SIZE).valid,
    false
  );
});

test('validateImageFile rejects files over 2MB default limit', () => {
  const largeFile = { size: 2.5 * 1024 * 1024, type: 'image/jpeg', name: 'large.jpg' };
  const result = validateImageFile(largeFile);
  assert.equal(result.valid, false);
  assert.ok(result.error?.includes('exceeds 2MB limit'));
});

test('validateImageFile rejects unsupported file formats like GIF or PDF', () => {
  const gifFile = { size: 500 * 1024, type: 'image/gif', name: 'anim.gif' };
  const resGif = validateImageFile(gifFile);
  assert.equal(resGif.valid, false);
  assert.ok(resGif.error?.includes('Invalid file format'));

  const pdfFile = { size: 500 * 1024, type: 'application/pdf', name: 'doc.pdf' };
  const resPdf = validateImageFile(pdfFile);
  assert.equal(resPdf.valid, false);
});

test('formatFileSize formats bytes, KB, and MB accurately', () => {
  assert.equal(formatFileSize(500), '500 B');
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
});
