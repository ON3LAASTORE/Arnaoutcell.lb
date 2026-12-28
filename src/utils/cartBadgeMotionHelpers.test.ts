import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CART_BADGE_BOUNCE_DURATION_MS,
  isCartCountIncrease,
  nextCartBounceChannel,
  resolveCartBadgePulseKeyframes,
  resolveCartBadgeRemovalPulseKeyframes,
  resolveCartBadgeSpringConfig,
  resolveCartDrawerScaleConfig,
  shouldTriggerCartBadgeBounce,
} from './cartBadgeMotionHelpers';

test('shouldTriggerCartBadgeBounce skips initial mount and fires on add or update', () => {
  assert.equal(shouldTriggerCartBadgeBounce(null, { cartCount: 2, activitySeq: 0 }), false);
  assert.equal(
    shouldTriggerCartBadgeBounce(
      { cartCount: 2, activitySeq: 0 },
      { cartCount: 2, activitySeq: 0 }
    ),
    false
  );
  // Adding an item increases both activitySeq and cartCount
  assert.equal(
    shouldTriggerCartBadgeBounce(
      { cartCount: 0, activitySeq: 0 },
      { cartCount: 1, activitySeq: 1 }
    ),
    true
  );
  // Updating quantity down or removing items triggers bounce
  assert.equal(
    shouldTriggerCartBadgeBounce(
      { cartCount: 3, activitySeq: 2 },
      { cartCount: 2, activitySeq: 3 }
    ),
    true
  );
  // Count change alone even if sequence unchanged still triggers bounce
  assert.equal(
    shouldTriggerCartBadgeBounce(
      { cartCount: 1, activitySeq: 1 },
      { cartCount: 4, activitySeq: 1 }
    ),
    true
  );
});

test('nextCartBounceChannel alternates cleanly between a and b for consecutive updates', () => {
  assert.equal(nextCartBounceChannel('idle'), 'a');
  assert.equal(nextCartBounceChannel('a'), 'b');
  assert.equal(nextCartBounceChannel('b'), 'a');
});

test('resolveCartBadgeSpringConfig returns lively spring physics normally and disables motion when reduced', () => {
  const active = resolveCartBadgeSpringConfig(false);
  assert.equal(active.enabled, true);
  assert.equal(active.durationMs, CART_BADGE_BOUNCE_DURATION_MS);
  assert.equal(active.badgeTransition.type, 'spring');
  assert.ok((active.badgeTransition.stiffness ?? 0) >= 400);
  assert.ok((active.badgeTransition.damping ?? 100) <= 20);
  assert.ok(active.badgeInitial.y < 0);
  assert.ok(active.badgeInitial.scale > 1.2);
  assert.ok(active.ring.targetScale > 1.5);

  const reduced = resolveCartBadgeSpringConfig(true);
  assert.equal(reduced.enabled, false);
  assert.equal(reduced.durationMs, 0);
  assert.equal(reduced.badgeInitial.scale, 1);
  assert.equal(reduced.badgeInitial.y, 0);
  assert.equal(reduced.ring.initialOpacity, 0);
});

test('isCartCountIncrease detects additions only and skips initial mount or removals', () => {
  assert.equal(isCartCountIncrease(null, { cartCount: 1, activitySeq: 0 }), false);
  assert.equal(
    isCartCountIncrease({ cartCount: 0, activitySeq: 0 }, { cartCount: 1, activitySeq: 1 }),
    true
  );
  assert.equal(
    isCartCountIncrease({ cartCount: 1, activitySeq: 1 }, { cartCount: 3, activitySeq: 2 }),
    true
  );
  assert.equal(
    isCartCountIncrease({ cartCount: 3, activitySeq: 2 }, { cartCount: 2, activitySeq: 3 }),
    false
  );
  assert.equal(
    isCartCountIncrease({ cartCount: 2, activitySeq: 3 }, { cartCount: 2, activitySeq: 4 }),
    false
  );
});

test('resolveCartBadgePulseKeyframes returns double-ring pulse and bounce keyframes and respects reduced motion', () => {
  const active = resolveCartBadgePulseKeyframes(false);
  assert.equal(active.enabled, true);
  assert.equal(active.durationMs, CART_BADGE_BOUNCE_DURATION_MS);
  assert.ok(active.badge.scale.length >= 4);
  assert.ok(Math.max(...active.badge.scale) >= 1.45);
  assert.ok(Math.min(...active.badge.y) <= -8);
  assert.equal(active.badge.scale[0], 1);
  assert.equal(active.badge.scale[active.badge.scale.length - 1], 1);
  assert.ok(active.primaryRing.opacity[0] >= 0.9);
  assert.equal(active.primaryRing.opacity[active.primaryRing.opacity.length - 1], 0);
  assert.ok(active.secondaryRing.delay > 0);
  assert.ok(
    active.secondaryRing.scale[active.secondaryRing.scale.length - 1] >
      active.primaryRing.scale[active.primaryRing.scale.length - 1]
  );

  const reduced = resolveCartBadgePulseKeyframes(true);
  assert.equal(reduced.enabled, false);
  assert.equal(reduced.durationMs, 0);
  assert.deepEqual(reduced.badge.scale, [1]);
  assert.deepEqual(reduced.primaryRing.opacity, [0]);
  assert.deepEqual(reduced.secondaryRing.opacity, [0]);
});

test('resolveCartDrawerScaleConfig returns smooth scale-up and bounce keyframes and respects reduced motion', () => {
  const active = resolveCartDrawerScaleConfig(false);
  assert.equal(active.enabled, true);
  assert.ok(active.durationMs > 0);
  assert.equal(active.scale[0], 1);
  assert.equal(active.scale[active.scale.length - 1], 1);
  assert.ok(Math.max(...active.scale) >= 1.3);
  assert.equal(active.scale.length, active.times.length);
  assert.equal(active.y.length, active.times.length);
  assert.ok(Math.min(...active.y) < 0);
  assert.equal(active.y[0], 0);
  assert.equal(active.y[active.y.length - 1], 0);

  const reduced = resolveCartDrawerScaleConfig(true);
  assert.equal(reduced.enabled, false);
  assert.equal(reduced.durationMs, 0);
  assert.deepEqual(reduced.scale, [1]);
  assert.deepEqual(reduced.y, [0]);
});

test('resolveCartBadgeRemovalPulseKeyframes returns smooth compress-and-pop scale keyframes and respects reduced motion', () => {
  const active = resolveCartBadgeRemovalPulseKeyframes(false);
  assert.equal(active.enabled, true);
  assert.ok(active.durationMs > 0);
  assert.equal(active.badge.scale[0], 1);
  assert.equal(active.badge.scale[active.badge.scale.length - 1], 1);
  assert.ok(Math.min(...active.badge.scale) < 1);
  assert.ok(Math.max(...active.badge.scale) > 1.1);
  assert.equal(active.badge.scale.length, active.badge.times.length);
  assert.ok(active.primaryRing.opacity[0] > 0);
  assert.equal(active.primaryRing.opacity[active.primaryRing.opacity.length - 1], 0);
  assert.deepEqual(active.secondaryRing.opacity, [0]);

  const reduced = resolveCartBadgeRemovalPulseKeyframes(true);
  assert.equal(reduced.enabled, false);
  assert.equal(reduced.durationMs, 0);
  assert.deepEqual(reduced.badge.scale, [1]);
  assert.deepEqual(reduced.primaryRing.opacity, [0]);
});
