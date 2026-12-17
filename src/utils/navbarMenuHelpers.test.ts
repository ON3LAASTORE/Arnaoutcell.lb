import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getHamburgerMenuItems,
  isHamburgerMenuItemActive,
} from './navbarMenuHelpers';

test('getHamburgerMenuItems returns all 9 navigation items in exact priority order (EN)', () => {
  const items = getHamburgerMenuItems('en');
  assert.equal(items.length, 9);
  assert.deepEqual(
    items.map((item) => item.label),
    [
      'Special Offers',
      '3D Model Viewer',
      'New Arrivals',
      'Best Sellers',
      'Brands',
      'Product Videos',
      'Services & Support',
      'Track Order',
      'Contact Us',
    ]
  );

  assert.equal(items[0].iconType, 'flame');
  assert.equal(items[0].isHighlighted, true);
  assert.equal(items[1].iconType, 'box');
  assert.equal(items[1].view, '3d-showcase');
  assert.equal(items[2].filterPreset, 'new');
  assert.equal(items[3].filterPreset, 'bestseller');
  assert.equal(items[5].iconType, 'video');
});

test('getHamburgerMenuItems returns full Arabic localization (AR)', () => {
  const items = getHamburgerMenuItems('ar');
  assert.equal(items.length, 9);
  assert.equal(items[0].isHighlighted, true);
  assert.equal(items[0].iconType, 'flame');
  assert.equal(items[1].iconType, 'box');
  assert.equal(items[5].iconType, 'video');
  assert.ok(items.every((item) => item.label.trim().length > 0));
});

test('isHamburgerMenuItemActive distinguishes views and New Arrivals vs Best Sellers presets', () => {
  const items = getHamburgerMenuItems('en');
  const offers = items[0];
  const viewer3d = items[1];
  const newArrivals = items[2];
  const bestSellers = items[3];
  const brands = items[4];

  assert.equal(isHamburgerMenuItemActive(offers, 'offers', 'all'), true);
  assert.equal(isHamburgerMenuItemActive(viewer3d, '3d-showcase', 'all'), true);
  assert.equal(isHamburgerMenuItemActive(brands, 'offers', 'all'), false);

  assert.equal(isHamburgerMenuItemActive(newArrivals, 'products', 'new'), true);
  assert.equal(isHamburgerMenuItemActive(bestSellers, 'products', 'new'), false);
  assert.equal(isHamburgerMenuItemActive(bestSellers, 'products', 'bestseller'), true);
  assert.equal(isHamburgerMenuItemActive(newArrivals, 'products', 'all'), false);
});
