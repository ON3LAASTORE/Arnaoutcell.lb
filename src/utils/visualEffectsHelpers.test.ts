import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldEnableInteractive3D,
  computeResponsiveFrameDensity,
  computeSpatialCardTransform,
  resolveScrollRevealConfig,
  resolvePageTransitionConfig,
  computeParallaxTiltOffsets,
} from './visualEffectsHelpers';

test('shouldEnableInteractive3D returns fallback when WebGL unsupported, lost, or reduced-motion active', () => {
  assert.equal(
    shouldEnableInteractive3D({ webglSupported: true, prefersReducedMotion: false }),
    'webgl'
  );
  assert.equal(
    shouldEnableInteractive3D({ webglSupported: false, prefersReducedMotion: false }),
    'fallback'
  );
  assert.equal(
    shouldEnableInteractive3D({ webglSupported: true, prefersReducedMotion: true }),
    'fallback'
  );
  assert.equal(
    shouldEnableInteractive3D({
      webglSupported: true,
      prefersReducedMotion: false,
      contextLost: true,
    }),
    'fallback'
  );
});

test('computeResponsiveFrameDensity maps viewports across 360px mobile to 8K ultrawide', () => {
  assert.equal(computeResponsiveFrameDensity(360), 'mobile-compact');
  assert.equal(computeResponsiveFrameDensity(768), 'tablet');
  assert.equal(computeResponsiveFrameDensity(1440), 'desktop');
  assert.equal(computeResponsiveFrameDensity(2560), 'qhd-4k');
  assert.equal(computeResponsiveFrameDensity(7680), 'ultrawide-8k');
});

test('computeSpatialCardTransform computes clamped tilt and spotlight on desktop hover and zeroes safely otherwise', () => {
  const hovered = computeSpatialCardTransform({
    pointerX: 200,
    pointerY: 0,
    width: 200,
    height: 200,
    maxTiltDeg: 8,
    scaleOnHover: 1.02,
    hoverSupported: true,
    reducedMotion: false,
    isHovered: true,
  });

  assert.equal(hovered.tiltX, 8);
  assert.equal(hovered.tiltY, 8);
  assert.equal(hovered.glowXPercent, 100);
  assert.equal(hovered.glowYPercent, 0);
  assert.equal(hovered.glowOpacity, 1);
  assert.match(hovered.transform, /rotateX\(8deg\) rotateY\(8deg\) scale3d\(1\.02, 1\.02, 1\)/);

  const touchResult = computeSpatialCardTransform({
    pointerX: 150,
    pointerY: 40,
    width: 200,
    height: 200,
    hoverSupported: false,
    reducedMotion: false,
    isHovered: true,
  });
  assert.equal(touchResult.tiltX, 0);
  assert.equal(touchResult.tiltY, 0);
  assert.equal(touchResult.glowOpacity, 0);

  const reducedResult = computeSpatialCardTransform({
    pointerX: 150,
    pointerY: 40,
    width: 200,
    height: 200,
    hoverSupported: true,
    reducedMotion: true,
    isHovered: true,
  });
  assert.equal(reducedResult.tiltX, 0);
  assert.equal(reducedResult.glowOpacity, 0);
});

test('resolveScrollRevealConfig staggers sections normally and disables motion under reducedMotion', () => {
  const standard = resolveScrollRevealConfig({ index: 2, reducedMotion: false, baseDelaySec: 0.05 });
  assert.equal(standard.initialOpacity, 0);
  assert.equal(standard.initialY, 18);
  assert.equal(standard.delaySec, 0.17);

  const reduced = resolveScrollRevealConfig({ index: 4, reducedMotion: true });
  assert.equal(reduced.initialOpacity, 1);
  assert.equal(reduced.initialY, 0);
  assert.equal(reduced.durationSec, 0);
});

test('resolvePageTransitionConfig preserves smooth timing and instant switch under reduced motion', () => {
  const normal = resolvePageTransitionConfig({ reducedMotion: false });
  assert.equal(normal.initialOpacity, 0);
  assert.equal(normal.animateOpacity, 1);
  assert.ok(normal.durationSec > 0);

  const reduced = resolvePageTransitionConfig({ reducedMotion: true });
  assert.equal(reduced.initialOpacity, 1);
  assert.equal(reduced.initialY, 0);
  assert.equal(reduced.durationSec, 0);
});

test('computeParallaxTiltOffsets computes clamped multi-layer depth offsets and zeroes safely when disabled', () => {
  const topRight = computeParallaxTiltOffsets({
    pointerX: 240,
    pointerY: 0,
    width: 240,
    height: 300,
    maxTiltDeg: 6,
    maxMediaShiftPx: 8,
    hoverSupported: true,
    reducedMotion: false,
    isHovered: true,
  });

  assert.equal(topRight.normX, 1);
  assert.equal(topRight.normY, -1);
  assert.equal(topRight.rotateX, 6);
  assert.equal(topRight.rotateY, 6);
  assert.equal(topRight.mediaOffsetX, 8);
  assert.equal(topRight.mediaOffsetY, -8);
  assert.equal(topRight.glareXPercent, 100);
  assert.equal(topRight.glareYPercent, 0);

  // Oversized pointer coordinates clamp cleanly
  const clamped = computeParallaxTiltOffsets({
    pointerX: -900,
    pointerY: 900,
    width: 200,
    height: 200,
    maxTiltDeg: 5,
    maxMediaShiftPx: 7,
    hoverSupported: true,
    reducedMotion: false,
    isHovered: true,
  });
  assert.equal(clamped.normX, -1);
  assert.equal(clamped.normY, 1);
  assert.equal(clamped.rotateX, -5);
  assert.equal(clamped.rotateY, -5);

  // Touch & reduced-motion return neutral resting offsets
  const touch = computeParallaxTiltOffsets({
    pointerX: 180,
    pointerY: 20,
    width: 200,
    height: 200,
    hoverSupported: false,
    reducedMotion: false,
    isHovered: true,
  });
  assert.equal(touch.rotateX, 0);
  assert.equal(touch.mediaOffsetX, 0);
  assert.equal(touch.glareXPercent, 50);

  const reduced = computeParallaxTiltOffsets({
    pointerX: 180,
    pointerY: 20,
    width: 200,
    height: 200,
    hoverSupported: true,
    reducedMotion: true,
    isHovered: true,
  });
  assert.equal(reduced.rotateY, 0);
  assert.equal(reduced.mediaOffsetY, 0);
  assert.equal(reduced.glareYPercent, 50);
});
