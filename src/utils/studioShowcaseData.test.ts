import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_PRODUCTS } from '../data/initialData';
import {
  DEFAULT_SHOWCASE_LIGHTING_MODE,
  SCROLL_STORY_CHAPTERS,
  SHOWCASE_CATEGORIES,
  SHOWCASE_LIGHTING_PRESETS,
  STUDIO_AUTO_ROTATE_DEFAULT_SPEED,
  STUDIO_AUTO_ROTATE_MAX_SPEED,
  STUDIO_AUTO_ROTATE_MIN_SPEED,
  TITANIUM_CHASSIS_COMPONENTS,
  clampAutoRotateSpeed,
  computeExplodedPosition,
  computeExplodedViewTogglePose,
  formatAutoRotateSpeed,
  formatShowcasePrice,
  getFinishPresetById,
  getShowcaseLightingPreset,
  interpolateStoryPose,
  isExplodedViewActive,
  resolveProductsForShowcaseCategory,
  shouldUseStaticStudioFallback,
  toAutoRotateAngularVelocity,
  toOrbitControlsAutoRotateSpeed,
} from './studioShowcaseData';

test('formatShowcasePrice formats USD and rounded Lebanese Pounds accurately', () => {
  assert.equal(formatShowcasePrice(319, 'USD'), '$319');
  assert.equal(formatShowcasePrice(1249.5, 'USD'), '$1,249.50');
  assert.equal(formatShowcasePrice(100, 'LBP', 89500), '8,950,000 L.L.');
  assert.equal(formatShowcasePrice(0, 'LBP'), '0 L.L.');
});

test('resolveProductsForShowcaseCategory returns preferred published inventory matches per category', () => {
  const audioItems = resolveProductsForShowcaseCategory(INITIAL_PRODUCTS, 'audio-creator', 3);
  assert.equal(audioItems.length, 3);
  assert.equal(audioItems[0].id, 'prod-sonywh1000xm5');

  const phoneItems = resolveProductsForShowcaseCategory(
    INITIAL_PRODUCTS,
    'smartphones-tablets',
    4
  );
  assert.equal(phoneItems.length, 4);
  assert.equal(phoneItems[0].id, 'prod-iphone16promax');
  assert.ok(
    phoneItems.every((item) => !/backpack|bag/i.test(`${item.category} ${item.name}`)),
    'smartphones-tablets must not include backpacks or bags'
  );

  const smartHomeItems = resolveProductsForShowcaseCategory(INITIAL_PRODUCTS, 'smart-home', 3);
  assert.equal(smartHomeItems.length, 3);
  assert.equal(smartHomeItems[0].id, 'prod-anker737');
});

test('interpolateStoryPose smoothly transitions across chapters and handles bounds', () => {
  const start = interpolateStoryPose(SCROLL_STORY_CHAPTERS, 0);
  assert.equal(start.chapterIndex, 0);
  assert.equal(start.explodeAmount, SCROLL_STORY_CHAPTERS[0].explodeAmount);

  const end = interpolateStoryPose(SCROLL_STORY_CHAPTERS, 1);
  assert.equal(end.chapterIndex, SCROLL_STORY_CHAPTERS.length - 1);
  assert.equal(
    end.explodeAmount,
    SCROLL_STORY_CHAPTERS[SCROLL_STORY_CHAPTERS.length - 1].explodeAmount
  );

  const mid = interpolateStoryPose(SCROLL_STORY_CHAPTERS, 0.5);
  assert.ok(mid.explodeAmount > 0.1 && mid.explodeAmount <= 1);
});

test('computeExplodedPosition clamps factor and offsets each axis cleanly', () => {
  assert.deepEqual(computeExplodedPosition([0, 1, 0], [0.4, 0.8, -0.2], 0.5), [0.2, 1.4, -0.1]);
  assert.deepEqual(computeExplodedPosition([0, 1, 0], [0.4, 0.8, -0.2], 2), [0.4, 1.8, -0.2]);
  assert.deepEqual(computeExplodedPosition([0, 1, 0], [0.4, 0.8, -0.2], -1), [0, 1, 0]);
});

test('showcase categories and finish presets resolve valid defaults', () => {
  assert.equal(SHOWCASE_CATEGORIES.length, 4);
  const preset = getFinishPresetById('nonexistent');
  assert.equal(preset.id, 'brushed-titanium');
  assert.equal(
    shouldUseStaticStudioFallback({ webglSupported: false, prefersReducedMotion: false }),
    true
  );
  assert.equal(
    shouldUseStaticStudioFallback({ webglSupported: true, prefersReducedMotion: true }),
    false
  );
});

test('auto-rotate speed helpers clamp bounds, map velocities, and format readouts', () => {
  assert.equal(clampAutoRotateSpeed(Number.NaN), STUDIO_AUTO_ROTATE_DEFAULT_SPEED);
  assert.equal(clampAutoRotateSpeed(-1), STUDIO_AUTO_ROTATE_MIN_SPEED);
  assert.equal(clampAutoRotateSpeed(99), STUDIO_AUTO_ROTATE_MAX_SPEED);
  assert.equal(clampAutoRotateSpeed(1.75), 1.75);

  assert.equal(toOrbitControlsAutoRotateSpeed(1), 3.75);
  assert.ok(toOrbitControlsAutoRotateSpeed(2.5) > toOrbitControlsAutoRotateSpeed(1));
  assert.ok(toAutoRotateAngularVelocity(2) > toAutoRotateAngularVelocity(1));
  assert.ok(Math.abs(toAutoRotateAngularVelocity(1) * 16 - Math.PI * 2) < 1e-6);

  assert.equal(formatAutoRotateSpeed(1), '1.0x');
  assert.equal(formatAutoRotateSpeed(1.25), '1.25x');
  assert.equal(formatAutoRotateSpeed(3), '3.0x');
  assert.equal(formatAutoRotateSpeed(0.1), '0.25x');
});

test('exploded view helpers toggle between assembled and internal chassis showcase', () => {
  assert.equal(isExplodedViewActive(0), false);
  assert.equal(isExplodedViewActive(0.45), false);
  assert.equal(isExplodedViewActive(0.5), true);
  assert.equal(isExplodedViewActive(1), true);

  const openPose = computeExplodedViewTogglePose(0);
  assert.equal(openPose.explodeAmount, 1);
  assert.equal(openPose.presetId, 'exploded');
  assert.ok(openPose.azimuth > 0.5);

  const closePose = computeExplodedViewTogglePose(1);
  assert.equal(closePose.explodeAmount, 0);
  assert.equal(closePose.presetId, 'hero');

  assert.ok(TITANIUM_CHASSIS_COMPONENTS.length >= 4);
  assert.ok(
    TITANIUM_CHASSIS_COMPONENTS.every(
      (c) => c.labelEn.length > 0 && c.labelAr.length > 0 && /^#[0-9A-Fa-f]{6}$/.test(c.swatchHex)
    )
  );
});

test('SHOWCASE_LIGHTING_PRESETS exposes Studio, Neon Cyber, Sunset Glow, and Clean White with distinct lighting', () => {
  assert.deepEqual(
    SHOWCASE_LIGHTING_PRESETS.map((p) => p.id),
    ['studio', 'neon-cyber', 'sunset-glow', 'clean-white']
  );
  assert.deepEqual(
    SHOWCASE_LIGHTING_PRESETS.map((p) => p.labelEn),
    ['Studio', 'Neon Cyber', 'Sunset Glow', 'Clean White']
  );

  const neon = getShowcaseLightingPreset('neon-cyber');
  const sunset = getShowcaseLightingPreset('sunset-glow');
  const white = getShowcaseLightingPreset('clean-white');
  const fallback = getShowcaseLightingPreset('unknown');

  assert.equal(fallback.id, DEFAULT_SHOWCASE_LIGHTING_MODE);
  assert.notEqual(neon.rimColor, sunset.rimColor);
  assert.ok(white.fillIntensity > neon.fillIntensity);
  assert.ok(white.exposure > fallback.exposure);
});


