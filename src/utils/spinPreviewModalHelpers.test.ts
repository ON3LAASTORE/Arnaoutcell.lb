import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPIN_ANGLE_WAYPOINTS,
  SPIN_PREVIEW_DEFAULT_DISTANCE,
  SPIN_PREVIEW_MAX_DISTANCE,
  SPIN_PREVIEW_MIN_DISTANCE,
  SPIN_SPEED_OPTIONS,
  azimuthRadiansToDegrees,
  clampSpinZoomDistance,
  degreesToAzimuthRadians,
  formatSpinDegreeReadout,
  isEligibleForSpinPreviewModal,
  normalizeSpinDegrees,
  resolveSpinCardinalLabel,
  stepSpinDegrees,
  stepSpinZoomDistance,
} from './spinPreviewModalHelpers';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS } from '../data/initialData';

test('normalizeSpinDegrees wraps negative and >360 angles cleanly into [0, 359]', () => {
  assert.equal(normalizeSpinDegrees(0), 0);
  assert.equal(normalizeSpinDegrees(360), 0);
  assert.equal(normalizeSpinDegrees(-45), 315);
  assert.equal(normalizeSpinDegrees(405), 45);
  assert.equal(normalizeSpinDegrees(Number.NaN), 0);
});

test('azimuthRadiansToDegrees and degreesToAzimuthRadians roundtrip accurately', () => {
  for (const deg of [0, 45, 90, 180, 270, 359]) {
    const rad = degreesToAzimuthRadians(deg);
    assert.equal(azimuthRadiansToDegrees(rad), deg);
  }
  assert.equal(azimuthRadiansToDegrees(-Math.PI / 2), 270);
});

test('stepSpinDegrees wraps across 0 and 360 boundaries smoothly', () => {
  assert.equal(stepSpinDegrees(350, 15), 5);
  assert.equal(stepSpinDegrees(10, -25), 345);
});

test('resolveSpinCardinalLabel and formatSpinDegreeReadout produce localized directional feedback', () => {
  assert.equal(formatSpinDegreeReadout(5), '005°');
  assert.equal(formatSpinDegreeReadout(180), '180°');
  assert.match(resolveSpinCardinalLabel(0, 'en'), /Front OLED/i);
  assert.match(resolveSpinCardinalLabel(180, 'en'), /Rear Camera/i);
  assert.match(resolveSpinCardinalLabel(90, 'en'), /Right Titanium Rail/i);
  assert.match(resolveSpinCardinalLabel(180, 'ar'), /الكاميرات/);
});

test('clampSpinZoomDistance and stepSpinZoomDistance keep camera distance bounded cleanly', () => {
  const closer = stepSpinZoomDistance(SPIN_PREVIEW_DEFAULT_DISTANCE, 'in');
  assert.ok(closer < SPIN_PREVIEW_DEFAULT_DISTANCE);
  assert.equal(clampSpinZoomDistance(0.5), SPIN_PREVIEW_MIN_DISTANCE);
  assert.equal(clampSpinZoomDistance(20), SPIN_PREVIEW_MAX_DISTANCE);
});

test('SPIN_ANGLE_WAYPOINTS and SPIN_SPEED_OPTIONS expose expected turntable configurations', () => {
  assert.deepEqual(
    SPIN_ANGLE_WAYPOINTS.map((w) => w.degrees),
    [0, 45, 90, 180, 270]
  );
  assert.equal(SPIN_SPEED_OPTIONS.length, 3);
  assert.ok(SPIN_SPEED_OPTIONS[1].speed > SPIN_SPEED_OPTIONS[0].speed);
});

test('isEligibleForSpinPreviewModal limits launch triggers to flagship smartphones', () => {
  const iphone = INITIAL_PRODUCTS.find((p) => p.id === 'prod-iphone16promax');
  const s25 = INITIAL_PRODUCTS.find((p) => p.id === 'prod-s25ultra');
  const mbp = INITIAL_PRODUCTS.find((p) => p.id === 'prod-macbookprom4');
  const budgetPhone = INITIAL_PRODUCTS.find((p) => p.id === 'prod-tecno-spark-50c');

  assert.equal(isEligibleForSpinPreviewModal(iphone, INITIAL_CATEGORIES), true);
  assert.equal(isEligibleForSpinPreviewModal(s25, INITIAL_CATEGORIES), true);
  assert.equal(isEligibleForSpinPreviewModal(mbp, INITIAL_CATEGORIES), false);
  assert.equal(isEligibleForSpinPreviewModal(budgetPhone, INITIAL_CATEGORIES), false);
});
