import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPan,
  clampZoom,
  formatZoomPercent,
  getNextLightboxIndex,
  stepZoom,
  toggleZoom,
  wheelZoom,
} from './lightboxZoomHelpers.ts';

test('clampZoom bounds values between 1x and 4x and handles non-finite inputs', () => {
  assert.equal(clampZoom(0.2), 1);
  assert.equal(clampZoom(2.345), 2.35);
  assert.equal(clampZoom(9), 4);
  assert.equal(clampZoom(Number.NaN), 1);
});

test('stepZoom zooms in and out cleanly within bounds', () => {
  assert.equal(stepZoom(1, 'in'), 1.5);
  assert.equal(stepZoom(3.8, 'in'), 4);
  assert.equal(stepZoom(2, 'out'), 1.5);
  assert.equal(stepZoom(1, 'out'), 1);
});

test('wheelZoom responds to scroll direction and caps per-tick delta', () => {
  assert.ok(wheelZoom(1, -120) > 1);
  assert.ok(wheelZoom(2, 120) < 2);
  assert.equal(wheelZoom(1.5, 0), 1.5);
  assert.ok(wheelZoom(1, -5000) <= 1.6);
  assert.equal(wheelZoom(1, 500), 1);
});

test('toggleZoom switches cleanly between fit (1x) and zoomed view', () => {
  assert.equal(toggleZoom(1), 2);
  assert.equal(toggleZoom(1, 2.5), 2.5);
  assert.equal(toggleZoom(2), 1);
  assert.equal(toggleZoom(1.5), 1);
});

test('clampPan zeroes pan at 1x zoom and clamps panning within zoomed stage bounds', () => {
  const stage = { width: 800, height: 600 };
  assert.deepEqual(clampPan({ x: 120, y: -80 }, 1, stage), { x: 0, y: 0 });
  assert.deepEqual(clampPan({ x: 500, y: -400 }, 2, stage), { x: 400, y: -300 });
  assert.deepEqual(clampPan({ x: 120, y: 90 }, 2, stage), { x: 120, y: 90 });
  assert.deepEqual(clampPan({ x: Number.NaN, y: Number.POSITIVE_INFINITY }, 2, stage), {
    x: 0,
    y: 0,
  });
});

test('getNextLightboxIndex wraps smoothly around gallery boundaries', () => {
  assert.equal(getNextLightboxIndex(0, 0, 'next'), -1);
  assert.equal(getNextLightboxIndex(0, 1, 'prev'), 0);
  assert.equal(getNextLightboxIndex(2, 3, 'next'), 0);
  assert.equal(getNextLightboxIndex(0, 3, 'prev'), 2);
  assert.equal(getNextLightboxIndex(1, 3, 'next'), 2);
});

test('formatZoomPercent formats zoom levels as whole percentages', () => {
  assert.equal(formatZoomPercent(1), '100%');
  assert.equal(formatZoomPercent(1.5), '150%');
  assert.equal(formatZoomPercent(4), '400%');
  assert.equal(formatZoomPercent(0.5), '100%');
});
