import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CART_BADGE_BOUNCE_DURATION_MS,
  nextCartBounceChannel,
  resolveCartBadgeSpringConfig,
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
