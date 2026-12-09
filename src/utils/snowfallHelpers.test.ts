import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSnowflakeCount,
  createSnowflakes,
  resolveSnowfallThemeColor,
  stepSnowflake,
  Snowflake,
} from './snowfallHelpers';

test('computeSnowflakeCount scales down density on mobile viewports', () => {
  assert.equal(computeSnowflakeCount(1440, 55), 55);
  assert.equal(computeSnowflakeCount(768, 55), 55);
  assert.equal(computeSnowflakeCount(375, 55), Math.floor(55 * 0.45));
  assert.equal(computeSnowflakeCount(375, -5), 0);
});

test('createSnowflakes builds bounded particles matching viewport and speed', () => {
  const flakes = createSnowflakes(1200, 800, 40, 1.5, () => 0.5);
  assert.equal(flakes.length, 40);
  for (const flake of flakes) {
    assert.equal(flake.x, 600);
    assert.equal(flake.y, 400);
    assert.ok(flake.radius >= 1 && flake.radius <= 3.5);
    assert.ok(flake.opacity >= 0.25 && flake.opacity <= 0.8);
    assert.ok(flake.speedY > 0);
  }
});

test('stepSnowflake moves particles downward with sinusoidal sway and wraps edges', () => {
  const flake: Snowflake = {
    x: 100,
    y: 799,
    radius: 2,
    speedY: 4,
    speedX: 0,
    opacity: 0.6,
    swayOffset: 0,
  };

  // Bottom wrap check
  stepSnowflake(flake, 0, 1000, 800, () => 0.25);
  assert.equal(flake.y, -2);
  assert.equal(flake.x, 250);

  // Horizontal wrap check (left -> right)
  flake.x = -5;
  flake.speedX = -2;
  stepSnowflake(flake, 0, 1000, 800);
  assert.equal(flake.x, 1002);
});

test('resolveSnowfallThemeColor returns visible colors for both dark and light modes', () => {
  assert.equal(resolveSnowfallThemeColor(true), '#ffffff');
  assert.notEqual(resolveSnowfallThemeColor(false), '#ffffff');
});
