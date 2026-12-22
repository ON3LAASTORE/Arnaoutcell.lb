import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOLIDAY_BANNER_MESSAGE_EN,
  WINTER_THEME_ENABLED,
  parseStoredSnowfallPref,
  resolveHolidayBannerText,
  resolveSnowfallToggleLabel,
  shouldAnimateWinterEffects,
} from './winterThemeHelpers';

test('HOLIDAY_BANNER_MESSAGE_EN matches the exact requested greeting text', () => {
  assert.equal(
    HOLIDAY_BANNER_MESSAGE_EN,
    '❄️ Merry Christmas & Happy New Year from ON ALAA STORE ❄️'
  );
  assert.equal(resolveHolidayBannerText('en'), HOLIDAY_BANNER_MESSAGE_EN);
  assert.ok(resolveHolidayBannerText('ar').includes('ON ALAA STORE'));
  assert.ok(resolveHolidayBannerText('ar').includes('❄️'));
});

test('WINTER_THEME_ENABLED defaults to true and reduced-motion disables animation', () => {
  assert.equal(WINTER_THEME_ENABLED, true);
  assert.equal(shouldAnimateWinterEffects(false, true), true);
  assert.equal(shouldAnimateWinterEffects(true, true), false);
  assert.equal(shouldAnimateWinterEffects(false, false), false);
});

test('parseStoredSnowfallPref defaults to true and honors explicit off values', () => {
  assert.equal(parseStoredSnowfallPref(null), true);
  assert.equal(parseStoredSnowfallPref(undefined), true);
  assert.equal(parseStoredSnowfallPref('true'), true);
  assert.equal(parseStoredSnowfallPref('false'), false);
  assert.equal(parseStoredSnowfallPref('0'), false);
});

test('resolveSnowfallToggleLabel returns clear localized action labels', () => {
  assert.equal(resolveSnowfallToggleLabel(true, 'en'), 'Pause snow');
  assert.equal(resolveSnowfallToggleLabel(false, 'en'), 'Show snow');
  assert.equal(resolveSnowfallToggleLabel(true, 'ar'), 'إيقاف تساقط الثلج');
  assert.equal(resolveSnowfallToggleLabel(false, 'ar'), 'تشغيل تساقط الثلج');
});
