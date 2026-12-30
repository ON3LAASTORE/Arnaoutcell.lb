import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTradeInShareText,
  buildTradeInWhatsAppUrl,
  calculateTradeInEstimate,
  calculateUpgradeSummary,
  filterEligibleUpgradePhones,
  filterTradeInDevices,
  normalizeLebanonWhatsAppNumber,
} from './tradeInHelpers';
import type { Product } from '../types';

test('filterTradeInDevices filters by brand, search query, and returns empty for Other', () => {
  const apple = filterTradeInDevices({ brand: 'Apple' });
  assert.ok(apple.length >= 10);
  assert.ok(apple.every((d) => d.brand === 'Apple'));

  const proMax = filterTradeInDevices({ brand: 'Apple', query: '15pm' });
  assert.ok(proMax.some((d) => d.id === 'iphone-15-pro-max'));

  const other = filterTradeInDevices({ brand: 'Other', query: 'iPhone' });
  assert.equal(other.length, 0);
});

test('calculateTradeInEstimate gives higher value for larger storage, mint condition, strong battery, and box', () => {
  const mintBox = calculateTradeInEstimate(
    {
      brand: 'Apple',
      deviceId: 'iphone-15-pro-max',
      storage: '512GB',
      condition: 'mint',
      batteryHealth: '90-100',
      issues: [],
      hasOriginalBox: true,
    },
    89500
  );

  const wornNoBox = calculateTradeInEstimate(
    {
      brand: 'Apple',
      deviceId: 'iphone-15-pro-max',
      storage: '256GB',
      condition: 'fair',
      batteryHealth: 'below-80',
      issues: ['screen'],
      hasOriginalBox: false,
    },
    89500
  );

  assert.ok(mintBox.midValueUsd > wornNoBox.midValueUsd);
  assert.ok(mintBox.lowValueUsd <= mintBox.midValueUsd && mintBox.midValueUsd <= mintBox.highValueUsd);
  assert.equal(mintBox.adjustments.some((a) => a.key === 'storage' && a.amountUsd > 0), true);
  assert.equal(mintBox.adjustments.some((a) => a.key === 'box' && a.amountUsd > 0), true);
  assert.equal(wornNoBox.adjustments.some((a) => a.key === 'battery' && a.amountUsd < 0), true);
  assert.equal(wornNoBox.adjustments.some((a) => a.key === 'issues' && a.amountUsd < 0), true);
  assert.ok(mintBox.midValueLbp === mintBox.midValueUsd * 89500);
});

test('calculateTradeInEstimate clamps severely damaged devices to minimum floor and flags recycle grade', () => {
  const result = calculateTradeInEstimate(
    {
      brand: 'Apple',
      deviceId: 'iphone-11',
      storage: '64GB',
      condition: 'damaged',
      batteryHealth: 'below-80',
      issues: ['screen', 'cameras', 'charging', 'biometrics', 'backGlass', 'carrierLocked'],
      hasOriginalBox: true, // Should NOT grant box bonus when damaged with 3+ issues
    },
    89500
  );

  assert.ok(result.midValueUsd >= 25);
  assert.equal(result.isMinimumFloor, true);
  assert.equal(result.isRecycleOnly, true);
  assert.equal(result.adjustments.some((a) => a.key === 'box'), false);
});

test('calculateTradeInEstimate supports custom device entry safely', () => {
  const custom = calculateTradeInEstimate(
    {
      brand: 'Other',
      deviceId: null,
      customDeviceName: 'Huawei Mate 60 Pro',
      customEstimatedValueUsd: 400,
      storage: '256GB',
      condition: 'good',
      batteryHealth: '90-100',
      issues: [],
      hasOriginalBox: false,
    },
    90000
  );

  assert.equal(custom.deviceLabel, 'Huawei Mate 60 Pro');
  assert.equal(custom.baseValueUsd, 400);
  assert.ok(custom.midValueUsd > 250 && custom.midValueUsd < 420);
  assert.equal(custom.lbpRateUsed, 90000);
});

test('calculateUpgradeSummary computes net balance and store credit accurately', () => {
  const est = calculateTradeInEstimate(
    {
      brand: 'Apple',
      deviceId: 'iphone-15-pro-max',
      storage: '256GB',
      condition: 'mint',
      batteryHealth: '90-100',
      issues: [],
      hasOriginalBox: false,
    },
    89500
  );

  const partial = calculateUpgradeSummary({
    upgradePriceUsd: 1200,
    estimate: est,
    lbpRate: 89500,
  });
  assert.equal(partial.isFullyCovered, false);
  assert.equal(partial.netBalanceMidUsd, 1200 - est.midValueUsd);
  assert.equal(partial.storeCreditUsd, 0);
  assert.ok(partial.savingsPercent > 0 && partial.savingsPercent < 100);

  const covered = calculateUpgradeSummary({
    upgradePriceUsd: 300,
    estimate: est,
    lbpRate: 89500,
  });
  assert.equal(covered.isFullyCovered, true);
  assert.equal(covered.netBalanceMidUsd, 0);
  assert.equal(covered.storeCreditUsd, est.midValueUsd - 300);
  assert.equal(covered.savingsPercent, 100);
});

test('filterEligibleUpgradePhones prioritizes published in-stock phones and supports search', () => {
  const mockProducts = [
    { id: 'p1', name: 'iPhone 17 Pro', nameAr: 'آيفون 17 برو', brand: 'Apple', category: 'Phones', price: 1350, stock: 4, isPublished: true, images: ['/a.jpg'] },
    { id: 'p2', name: 'Samsung Galaxy S26 Ultra', nameAr: 'سامسونج S26 ألترا', brand: 'Samsung', category: 'Phones', price: 1190, stock: 3, isPublished: true, images: ['/b.jpg'] },
    { id: 'p3', name: 'Old Phone Sold Out', nameAr: 'هاتف نفد', brand: 'Apple', category: 'Phones', price: 500, stock: 0, isPublished: true, images: ['/c.jpg'] },
    { id: 'p4', name: 'USB Cable', nameAr: 'كابل', brand: 'Anker', category: 'Chargers', price: 15, stock: 20, isPublished: true, images: ['/d.jpg'] },
    { id: 'p5', name: 'Sony WH-1000XM5 Wireless Headphones', nameAr: 'سماعات سوني', brand: 'Sony', category: 'Headphones', price: 320, stock: 5, isPublished: true, images: ['/e.jpg'] },
    { id: 'p6', name: 'Xiaomi Robot Vacuum X20+', nameAr: 'مكنسة شاومي', brand: 'Xiaomi', category: 'Smart Home', price: 489, stock: 2, isPublished: true, images: ['/f.jpg'] },
  ] as Product[];

  const phones = filterEligibleUpgradePhones(mockProducts, 89500);
  assert.equal(phones.length, 2);
  assert.equal(phones[0].id, 'p1');
  assert.equal(phones[1].id, 'p2');

  const searched = filterEligibleUpgradePhones(mockProducts, 89500, 'samsung');
  assert.equal(searched.length, 1);
  assert.equal(searched[0].id, 'p2');
});

test('buildTradeInWhatsAppUrl and buildTradeInShareText support EN and AR RTL cleanly', () => {
  const input = {
    brand: 'Samsung' as const,
    deviceId: 'galaxy-s24-ultra',
    storage: '256GB' as const,
    condition: 'good' as const,
    batteryHealth: '80-89' as const,
    issues: ['backGlass' as const],
    hasOriginalBox: true,
  };
  const estimate = calculateTradeInEstimate(input, 89500);

  const enText = buildTradeInShareText({
    input,
    estimate,
    upgradeDeviceName: 'Galaxy S26 Ultra',
    upgradePriceUsd: 1190,
    lang: 'en',
  });
  assert.ok(enText.includes('Samsung Galaxy S24 Ultra'));
  assert.ok(enText.includes('Galaxy S26 Ultra'));
  assert.ok(enText.includes('Estimated balance to pay'));

  const arText = buildTradeInShareText({
    input,
    estimate,
    upgradeDeviceName: 'Galaxy S26 Ultra',
    upgradePriceUsd: 1190,
    lang: 'ar',
  });
  assert.ok(arText.includes('القيمة التقديرية'));
  assert.ok(arText.includes('الفرق التقديري للدفع'));

  const waUrl = buildTradeInWhatsAppUrl({
    input,
    estimate,
    upgradeDeviceName: 'Galaxy S26 Ultra',
    upgradePriceUsd: 1190,
    lang: 'en',
    whatsappNumber: '70 773 067',
  });
  assert.ok(waUrl.startsWith('https://wa.me/96170773067?text='));
  assert.equal(normalizeLebanonWhatsAppNumber('03 123 456'), '9613123456');
});
