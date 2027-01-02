import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCartToastInput,
  buildCouponRemovedToastInput,
  buildCouponToastInput,
  buildWishlistToastInput,
  dismissToast,
  enqueueToast,
  MAX_VISIBLE_TOASTS,
  truncateToastProductTitle,
} from './toastHelpers';

test('enqueueToast deduplicates by dedupeKey and caps stack size', () => {
  let list = enqueueToast([], { kind: 'cart', tone: 'success', title: 'Item 1', dedupeKey: 'k1' }, 100, 't1');
  list = enqueueToast(list, { kind: 'cart', tone: 'accent', title: 'Item 1 x2', dedupeKey: 'k1' }, 200, 't2');
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 't2');
  assert.equal(list[0].title, 'Item 1 x2');

  list = enqueueToast(list, { kind: 'wishlist', tone: 'accent', title: 'Saved 1' }, 300, 't3');
  list = enqueueToast(list, { kind: 'coupon', tone: 'success', title: 'Coupon OK' }, 400, 't4');
  list = enqueueToast(list, { kind: 'cart', tone: 'neutral', title: 'Removed' }, 500, 't5');
  assert.equal(list.length, MAX_VISIBLE_TOASTS);
  assert.deepEqual(list.map((t) => t.id), ['t3', 't4', 't5']);
});

test('dismissToast removes only matching toast id', () => {
  let list = enqueueToast([], { kind: 'cart', tone: 'success', title: 'A' }, 1, 'a');
  list = enqueueToast(list, { kind: 'wishlist', tone: 'accent', title: 'B' }, 2, 'b');
  const next = dismissToast(list, 'a');
  assert.deepEqual(next.map((t) => t.id), ['b']);
});

test('truncateToastProductTitle preserves short titles and truncates long names cleanly', () => {
  assert.equal(truncateToastProductTitle('  iPhone   16 Pro  '), 'iPhone 16 Pro');
  const longName = 'Samsung Galaxy S26 Ultra Titanium Gray 512GB Special Edition Bundle';
  const truncated = truncateToastProductTitle(longName, 30);
  assert.ok(truncated.length <= 30);
  assert.ok(truncated.endsWith('…'));
});

test('buildWishlistToastInput supports EN/AR added, removed, and imported states', () => {
  const enAdd = buildWishlistToastInput('added', 'en', { productTitle: 'AirPods Pro 2', productId: 'p1' });
  assert.equal(enAdd.kind, 'wishlist');
  assert.equal(enAdd.tone, 'accent');
  assert.equal(enAdd.action?.target, 'wishlist');
  assert.equal(enAdd.dedupeKey, 'wishlist:p1');

  const arAdd = buildWishlistToastInput('added', 'ar', { productTitle: 'AirPods Pro 2', productId: 'p1' });
  assert.match(arAdd.title, /المفضلة/);
  assert.equal(arAdd.action?.label, 'عرض');

  const imported = buildWishlistToastInput('imported', 'en', { addedCount: 3 });
  assert.match(imported.title, /3 items/);

  const removed = buildWishlistToastInput('removed', 'en', { productTitle: 'AirPods Pro 2' });
  assert.equal(removed.tone, 'neutral');
  assert.equal(removed.action, undefined);
});

test('buildCartToastInput builds localized copy for add, bundle, qty update, remove, and clear', () => {
  const added = buildCartToastInput('added', 'en', {
    productTitle: 'OPPO Reno 16',
    quantity: 1,
    variantLabel: '12/256GB',
    color: 'Silver',
  });
  assert.equal(added.title, 'Added to cart');
  assert.equal(added.description, 'OPPO Reno 16 — 12/256GB · Silver');
  assert.equal(added.action?.target, 'cart');

  const bundle = buildCartToastInput('bundleAdded', 'en', { productTitle: 'OPPO Reno 16', accessoryCount: 2 });
  assert.match(bundle.title, /3 items/);

  const qty = buildCartToastInput('quantityUpdated', 'ar', { productTitle: 'OPPO Reno 16', quantity: 4 });
  assert.match(qty.title, /×4/);

  const hiddenAction = buildCartToastInput('added', 'en', {
    productTitle: 'OPPO Reno 16',
    showViewCartAction: false,
  });
  assert.equal(hiddenAction.action, undefined);

  const cleared = buildCartToastInput('cleared', 'en');
  assert.equal(cleared.tone, 'neutral');
});

test('buildCouponToastInput formats savings, message fallback, and removal in EN and AR', () => {
  const pct = buildCouponToastInput(
    {
      isValid: true,
      normalizedCode: 'WELCOME10',
      discount: 25,
      messageEn: '10% discount applied!',
      messageAr: 'تم تطبيق خصم 10%!',
    },
    'en'
  );
  assert.equal(pct.kind, 'coupon');
  assert.equal(pct.title, 'Coupon WELCOME10 applied');
  assert.equal(pct.description, 'Saved $25.00 on your order');

  const freeShip = buildCouponToastInput(
    {
      isValid: true,
      normalizedCode: 'FREESHIP',
      discount: 0,
      messageEn: 'Free delivery applied!',
      messageAr: 'تم تطبيق التوصيل المجاني!',
    },
    'ar'
  );
  assert.match(freeShip.title, /FREESHIP/);
  assert.match(freeShip.description ?? '', /التوصيل المجاني/);

  const removed = buildCouponRemovedToastInput('welcome10', 'en');
  assert.equal(removed.tone, 'neutral');
  assert.equal(removed.description, 'WELCOME10');
});
