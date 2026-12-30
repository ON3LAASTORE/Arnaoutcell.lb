import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ORBIT_AUTO_ROTATE_SPEED,
  ORBIT_CLICK_DRAG_THRESHOLD_PX,
  ORBIT_MAX_PITCH,
  ORBIT_MAX_ZOOM_OFFSET,
  ORBIT_MIN_ZOOM_OFFSET,
  SPARKLE_DOME_INNER_RADIUS,
  applyOrbitDragDelta,
  applyOrbitKeyboardStep,
  applyOrbitPinchZoomDelta,
  applyOrbitZoomDelta,
  beginOrbitDrag,
  createInitialGlobeOrbitState,
  createTrailSparklePool,
  endOrbitDrag,
  isOrbitClickRelease,
  spawnTrailSparkle,
  stepGlobeOrbit,
  stepSparkleParticle,
  stepTrailSparklePool,
  triggerSparkleBurst,
  type SparkleParticleState,
} from './surpriseGlobePhysics';

test('isOrbitClickRelease cleanly separates quick taps from intentional orbit drags', () => {
  assert.equal(isOrbitClickRelease(0), true);
  assert.equal(isOrbitClickRelease(ORBIT_CLICK_DRAG_THRESHOLD_PX - 0.1), true);
  assert.equal(isOrbitClickRelease(ORBIT_CLICK_DRAG_THRESHOLD_PX), false);
  assert.equal(isOrbitClickRelease(42), false);
});

test('applyOrbitDragDelta updates yaw, clamps pitch, accumulates distance, and pumps swirl energy', () => {
  let state = beginOrbitDrag(createInitialGlobeOrbitState());
  state = applyOrbitDragDelta(state, 120, -900, 1280, 720, 0.016);

  assert.ok(state.yaw > 0, 'horizontal drag should advance yaw');
  assert.equal(state.pitch, -ORBIT_MAX_PITCH, 'vertical pitch must clamp tightly within upper bound');
  assert.ok(state.dragDistancePx > 900, 'cumulative drag distance should track pointer travel');
  assert.ok(state.swirlEnergy > 0.2, 'fast drag should energize the snow globe sparkle swirl');

  state = applyOrbitDragDelta(state, -30, 1800, 1280, 720, 0.016);
  assert.equal(state.pitch, ORBIT_MAX_PITCH, 'vertical pitch must clamp tightly within lower bound');
});

test('applyOrbitZoomDelta clamps zoom offsets inside safe rest camera limits', () => {
  let state = createInitialGlobeOrbitState();

  for (let i = 0; i < 40; i += 1) {
    state = applyOrbitZoomDelta(state, -240);
  }
  assert.equal(state.targetZoomOffset, ORBIT_MIN_ZOOM_OFFSET);

  for (let i = 0; i < 40; i += 1) {
    state = applyOrbitZoomDelta(state, 240);
  }
  assert.equal(state.targetZoomOffset, ORBIT_MAX_ZOOM_OFFSET);
});

test('stepGlobeOrbit damps release velocity, decays swirlEnergy, and resumes auto-rotate smoothly', () => {
  let state = beginOrbitDrag(createInitialGlobeOrbitState());
  state = applyOrbitDragDelta(state, 90, 20, 1280, 720, 0.016);
  state = endOrbitDrag(state);

  const velAfterRelease = Math.abs(state.velYaw);
  const swirlAfterRelease = state.swirlEnergy;
  assert.ok(velAfterRelease > 0);
  assert.ok(swirlAfterRelease > 0);

  // Coast for 1.5s
  for (let i = 0; i < 60; i += 1) {
    state = stepGlobeOrbit(state, 0.025, true);
  }

  assert.ok(Math.abs(state.velYaw) < velAfterRelease * 0.05, 'momentum velocity must decay exponentially');
  assert.ok(state.swirlEnergy < swirlAfterRelease * 0.45, 'swirl energy must settle calmly after release');

  const yawBeforeAuto = state.yaw;
  state = stepGlobeOrbit(state, 0.05, true);
  assert.ok(
    state.yaw > yawBeforeAuto + ORBIT_AUTO_ROTATE_SPEED * 0.03,
    'slow auto-rotation should resume cleanly once coasting settles'
  );
});

test('triggerSparkleBurst spikes burstPulse and swirlEnergy which decay gracefully', () => {
  let state = triggerSparkleBurst(createInitialGlobeOrbitState(), 1);
  assert.equal(state.burstPulse, 1);
  assert.ok(state.swirlEnergy >= 0.8);

  for (let i = 0; i < 40; i += 1) {
    state = stepGlobeOrbit(state, 0.05, true);
  }
  assert.ok(state.burstPulse < 0.05, 'burst pulse should fade quickly after tap');
  assert.ok(state.swirlEnergy < 0.25, 'swirl energy should gradually calm down');
});

test('stepSparkleParticle reacts strongly to nearby pointer vortex and stays strictly inside dome', () => {
  const particle: SparkleParticleState = {
    x: 0.4,
    y: 0.2,
    z: 0.3,
    vx: 0,
    vy: 0,
    vz: 0,
    homeRadius: 0.5,
    homeTheta: 0.64,
    homeY: 0.2,
    angularSpeed: 0.12,
    bobPhase: 0.5,
    bobAmp: 0.04,
  };

  stepSparkleParticle(particle, {
    dt: 0.016,
    elapsedSec: 1.0,
    swirlEnergy: 0.4,
    burstPulse: 0,
    domeInnerRadius: SPARKLE_DOME_INNER_RADIUS,
    pointer: {
      active: true,
      x: 0.25,
      y: 0.15,
      z: 0.3,
      vx: 3.0,
      vy: 1.5,
    },
  });

  const speed = Math.hypot(particle.vx, particle.vy, particle.vz);
  assert.ok(speed > 0.08, 'pointer vortex should impart noticeable swirl velocity');

  // Extreme outward impulse must still be clamped inside the glass dome
  particle.x = 4.0;
  particle.y = 3.0;
  particle.z = 2.0;
  particle.vx = 12;
  particle.vy = 9;
  particle.vz = 8;

  stepSparkleParticle(particle, {
    dt: 0.016,
    elapsedSec: 1.1,
    swirlEnergy: 1.0,
    burstPulse: 1.0,
    domeInnerRadius: SPARKLE_DOME_INNER_RADIUS,
  });

  const radiusAfter = Math.hypot(particle.x, particle.y, particle.z);
  assert.ok(
    radiusAfter <= SPARKLE_DOME_INNER_RADIUS + 1e-6,
    `particle radius ${radiusAfter} must stay inside dome inner radius ${SPARKLE_DOME_INNER_RADIUS}`
  );
});

test('stepSparkleParticle spins faster around dome axis when swirlEnergy increases', () => {
  const calm: SparkleParticleState = {
    x: 1,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    homeRadius: 1,
    homeTheta: 0,
    homeY: 0,
    angularSpeed: 0.1,
    bobPhase: 0,
    bobAmp: 0,
  };
  const swirled: SparkleParticleState = { ...calm };

  stepSparkleParticle(calm, { dt: 0.05, elapsedSec: 1, swirlEnergy: 0, burstPulse: 0 });
  stepSparkleParticle(swirled, { dt: 0.05, elapsedSec: 1, swirlEnergy: 1, burstPulse: 0.6 });

  assert.ok(
    swirled.homeTheta > calm.homeTheta * 4,
    'swirlEnergy should dramatically accelerate orbital snow globe motion'
  );
});

test('applyOrbitPinchZoomDelta zooms in when fingers spread apart and clamps bounds', () => {
  let state = createInitialGlobeOrbitState();
  state = applyOrbitPinchZoomDelta(state, 100, 180);
  assert.ok(state.targetZoomOffset < 0, 'spreading fingers apart should zoom closer');
  assert.ok(state.swirlEnergy > 0, 'pinch zooming should add gentle sparkle energy');

  for (let i = 0; i < 30; i += 1) {
    state = applyOrbitPinchZoomDelta(state, 100, 220);
  }
  assert.equal(state.targetZoomOffset, ORBIT_MIN_ZOOM_OFFSET);

  for (let i = 0; i < 30; i += 1) {
    state = applyOrbitPinchZoomDelta(state, 220, 100);
  }
  assert.equal(state.targetZoomOffset, ORBIT_MAX_ZOOM_OFFSET);
});

test('applyOrbitKeyboardStep smoothly orbits, zooms, and recenters the globe', () => {
  let state = createInitialGlobeOrbitState();
  state = applyOrbitKeyboardStep(state, 'right');
  assert.ok(state.velYaw > 0);
  state = applyOrbitKeyboardStep(state, 'up');
  assert.ok(state.velPitch < 0);
  state = applyOrbitKeyboardStep(state, 'zoomIn');
  assert.ok(state.targetZoomOffset < 0);

  state = applyOrbitKeyboardStep(state, 'reset');
  assert.equal(state.velYaw, 0);
  assert.equal(state.velPitch, 0);
  assert.equal(state.targetZoomOffset, 0);
});

test('trail sparkle pool spawns clamped motes, drifts, and expires cleanly', () => {
  const pool = createTrailSparklePool(4);
  spawnTrailSparkle(pool, { x: 4, y: 0, z: 0, vx: 1.5, vy: 0.4, life: 0.4 });
  spawnTrailSparkle(pool, { x: 0.2, y: 0.3, z: 0.1, vx: -0.5, vy: 0.2, life: 0.8 });

  assert.ok(
    Math.hypot(pool.items[0].x, pool.items[0].y, pool.items[0].z) <= SPARKLE_DOME_INNER_RADIUS,
    'spawned trail sparkle must stay clamped inside crystal dome'
  );

  const activeAfterStart = stepTrailSparklePool(pool, 0.05);
  assert.equal(activeAfterStart, 2);

  // Advance past shorter life (0.4s)
  let remaining = 0;
  for (let i = 0; i < 10; i += 1) {
    remaining = stepTrailSparklePool(pool, 0.05);
  }
  assert.equal(remaining, 1);

  // Advance past longer life (0.8s)
  for (let i = 0; i < 12; i += 1) {
    remaining = stepTrailSparklePool(pool, 0.05);
  }
  assert.equal(remaining, 0);
});
