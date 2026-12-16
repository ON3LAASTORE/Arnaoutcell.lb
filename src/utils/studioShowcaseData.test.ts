import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_PRODUCTS } from '../data/initialData';
import {
  SCROLL_STORY_CHAPTERS,
  SHOWCASE_CATEGORIES,
  STUDIO_AUTO_ROTATE_DEFAULT_SPEED,
  STUDIO_AUTO_ROTATE_MAX_SPEED,
  STUDIO_AUTO_ROTATE_MIN_SPEED,
  clampAutoRotateSpeed,
  computeExplodedPosition,
  formatAutoRotateSpeed,
  formatShowcasePrice,
  getFinishPresetById,
  interpolateStoryPose,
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

