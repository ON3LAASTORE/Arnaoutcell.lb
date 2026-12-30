export const ORBIT_MAX_PITCH = 0.52;
export const ORBIT_MIN_ZOOM_OFFSET = -0.92;
export const ORBIT_MAX_ZOOM_OFFSET = 1.45;
export const ORBIT_CLICK_DRAG_THRESHOLD_PX = 8;
export const ORBIT_AUTO_ROTATE_SPEED = 0.16;
export const SPARKLE_DOME_INNER_RADIUS = 2.14;
export const TRAIL_SPARKLE_DEFAULT_LIFETIME_SEC = 0.85;

export interface GlobeOrbitState {
  yaw: number;
  pitch: number;
  velYaw: number;
  velPitch: number;
  zoomOffset: number;
  targetZoomOffset: number;
  isDragging: boolean;
  dragDistancePx: number;
  swirlEnergy: number;
  burstPulse: number;
  idleSinceReleaseSec: number;
}

export interface SparkleParticleState {
  // Current local position inside the crystal dome
  x: number;
  y: number;
  z: number;
  // Current local velocity
  vx: number;
  vy: number;
  vz: number;
  // Home orbital distribution parameters
  homeRadius: number;
  homeTheta: number;
  homeY: number;
  angularSpeed: number;
  bobPhase: number;
  bobAmp: number;
}

export interface PointerFieldInput {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  radius?: number;
  strength?: number;
}

export interface SparkleStepOptions {
  dt: number;
  elapsedSec: number;
  swirlEnergy: number;
  burstPulse: number;
  domeInnerRadius?: number;
  pointer?: PointerFieldInput;
}

export type OrbitKeyboardAction = 'left' | 'right' | 'up' | 'down' | 'zoomIn' | 'zoomOut' | 'reset';

export interface TrailSparkleState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
}

export interface TrailSparklePool {
  items: TrailSparkleState[];
  cursor: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(value, min), max);
}

function sanitizeDt(dt: number): number {
  if (!Number.isFinite(dt)) return 0.016;
  return clamp(dt, 0.001, 0.1);
}

export function createInitialGlobeOrbitState(): GlobeOrbitState {
  return {
    yaw: 0,
    pitch: 0.06,
    velYaw: 0,
    velPitch: 0,
    zoomOffset: 0,
    targetZoomOffset: 0,
    isDragging: false,
    dragDistancePx: 0,
    swirlEnergy: 0,
    burstPulse: 0,
    idleSinceReleaseSec: 2,
  };
}

/**
 * Distinguishes a quick tap/click on the globe (which launches the dive)
 * from an intentional drag-to-orbit gesture.
 */
export function isOrbitClickRelease(
  dragDistancePx: number,
  thresholdPx: number = ORBIT_CLICK_DRAG_THRESHOLD_PX
): boolean {
  if (!Number.isFinite(dragDistancePx)) return true;
  return dragDistancePx < Math.max(1, thresholdPx);
}

/**
 * Begins an orbit pointer drag sequence.
 */
export function beginOrbitDrag(state: GlobeOrbitState): GlobeOrbitState {
  return {
    ...state,
    isDragging: true,
    dragDistancePx: 0,
    idleSinceReleaseSec: 0,
  };
}

/**
 * Applies a pointer drag delta in CSS pixels to the globe orbit state,
 * imparting inertial spin velocity and pumping snow-globe swirl energy.
 */
export function applyOrbitDragDelta(
  state: GlobeOrbitState,
  dx: number,
  dy: number,
  viewportWidth: number,
  viewportHeight: number,
  dt: number
): GlobeOrbitState {
  const safeDt = sanitizeDt(dt);
  const w = Math.max(viewportWidth || 1, 320);
  const h = Math.max(viewportHeight || 1, 320);
  const stepDist = Math.hypot(dx, dy);

  const yawScale = 4.2 / Math.min(w, 960);
  const pitchScale = 2.6 / Math.min(h, 820);
  const dYaw = dx * yawScale;
  const dPitch = dy * pitchScale;

  const instVelYaw = clamp(dYaw / safeDt, -5.2, 5.2);
  const instVelPitch = clamp(dPitch / safeDt, -3.2, 3.2);

  // Blend instantaneous pointer velocity with existing velocity for buttery momentum
  const velYaw = state.velYaw * 0.35 + instVelYaw * 0.65;
  const velPitch = state.velPitch * 0.35 + instVelPitch * 0.65;

  const speedNorm = clamp((stepDist / Math.max(safeDt, 0.008)) / 1400, 0, 1);
  const swirlEnergy = clamp(state.swirlEnergy + speedNorm * 0.42, 0, 1);

  return {
    ...state,
    yaw: state.yaw + dYaw,
    pitch: clamp(state.pitch + dPitch, -ORBIT_MAX_PITCH, ORBIT_MAX_PITCH),
    velYaw,
    velPitch,
    dragDistancePx: state.dragDistancePx + stepDist,
    swirlEnergy,
    idleSinceReleaseSec: 0,
  };
}

/**
 * Ends an active orbit drag gesture and triggers a gentle sparkle shimmer if spun briskly.
 */
export function endOrbitDrag(state: GlobeOrbitState): GlobeOrbitState {
  const spinSpeed = Math.hypot(state.velYaw, state.velPitch);
  const releaseBoost = spinSpeed > 1.2 ? clamp((spinSpeed - 1.2) / 3.8, 0, 0.55) : 0;
  return {
    ...state,
    isDragging: false,
    swirlEnergy: clamp(state.swirlEnergy + releaseBoost, 0, 1),
    idleSinceReleaseSec: 0,
  };
}

/**
 * Clamps mouse-wheel or trackpad zoom adjustments around the responsive rest camera distance.
 */
export function applyOrbitZoomDelta(state: GlobeOrbitState, deltaY: number): GlobeOrbitState {
  if (!Number.isFinite(deltaY) || deltaY === 0) return state;
  const clampedDelta = clamp(deltaY, -240, 240);
  const nextTarget = clamp(
    state.targetZoomOffset + clampedDelta * 0.0024,
    ORBIT_MIN_ZOOM_OFFSET,
    ORBIT_MAX_ZOOM_OFFSET
  );
  return {
    ...state,
    targetZoomOffset: nextTarget,
  };
}

/**
 * Applies a two-finger pinch gesture distance change (in CSS px) to the clamped zoom target.
 * Pinching fingers apart (nextDistance > prevDistance) zooms closer to the globe.
 */
export function applyOrbitPinchZoomDelta(
  state: GlobeOrbitState,
  prevDistancePx: number,
  nextDistancePx: number
): GlobeOrbitState {
  if (!Number.isFinite(prevDistancePx) || !Number.isFinite(nextDistancePx)) return state;
  if (prevDistancePx < 10 || nextDistancePx < 10) return state;

  const deltaPx = nextDistancePx - prevDistancePx;
  const clampedDelta = clamp(deltaPx, -120, 120);
  const nextTarget = clamp(
    state.targetZoomOffset - clampedDelta * 0.0085,
    ORBIT_MIN_ZOOM_OFFSET,
    ORBIT_MAX_ZOOM_OFFSET
  );
  return {
    ...state,
    targetZoomOffset: nextTarget,
    swirlEnergy: clamp(state.swirlEnergy + Math.abs(clampedDelta) * 0.0022, 0, 1),
    idleSinceReleaseSec: 0,
  };
}

/**
 * Applies a smooth keyboard orbit, zoom, or recenter impulse for accessible globe control.
 */
export function applyOrbitKeyboardStep(
  state: GlobeOrbitState,
  action: OrbitKeyboardAction
): GlobeOrbitState {
  if (action === 'reset') {
    return {
      ...state,
      velYaw: 0,
      velPitch: 0,
      pitch: 0.06,
      targetZoomOffset: 0,
      swirlEnergy: clamp(Math.max(state.swirlEnergy, 0.35), 0, 1),
      idleSinceReleaseSec: 0,
    };
  }
  if (action === 'left') {
    return {
      ...state,
      velYaw: clamp(state.velYaw - 1.15, -4.5, 4.5),
      swirlEnergy: clamp(state.swirlEnergy + 0.16, 0, 1),
      idleSinceReleaseSec: 0,
    };
  }
  if (action === 'right') {
    return {
      ...state,
      velYaw: clamp(state.velYaw + 1.15, -4.5, 4.5),
      swirlEnergy: clamp(state.swirlEnergy + 0.16, 0, 1),
      idleSinceReleaseSec: 0,
    };
  }
  if (action === 'up') {
    return {
      ...state,
      velPitch: clamp(state.velPitch - 0.72, -2.8, 2.8),
      swirlEnergy: clamp(state.swirlEnergy + 0.1, 0, 1),
      idleSinceReleaseSec: 0,
    };
  }
  if (action === 'down') {
    return {
      ...state,
      velPitch: clamp(state.velPitch + 0.72, -2.8, 2.8),
      swirlEnergy: clamp(state.swirlEnergy + 0.1, 0, 1),
      idleSinceReleaseSec: 0,
    };
  }
  if (action === 'zoomIn') {
    return applyOrbitZoomDelta(state, -140);
  }
  return applyOrbitZoomDelta(state, 140);
}

/**
 * Triggers a luminous sparkle swirl/burst pulse (e.g., on brisk pointer swipe or dive tap).
 */
export function triggerSparkleBurst(state: GlobeOrbitState, intensity: number = 1): GlobeOrbitState {
  const clamped = clamp(intensity, 0, 1);
  return {
    ...state,
    swirlEnergy: clamp(Math.max(state.swirlEnergy, clamped * 0.85), 0, 1),
    burstPulse: clamp(Math.max(state.burstPulse, clamped), 0, 1),
  };
}

/**
 * Advances orbit rotation with exponential inertia damping, soft pitch settling,
 * smooth auto-rotate resumption, and swirl/burst decay.
 */
export function stepGlobeOrbit(
  state: GlobeOrbitState,
  dt: number,
  isIdle: boolean
): GlobeOrbitState {
  const safeDt = sanitizeDt(dt);

  let { yaw, pitch, velYaw, velPitch, zoomOffset, targetZoomOffset, swirlEnergy, burstPulse, idleSinceReleaseSec } =
    state;

  // Smooth zoom damping in all phases
  const zoomAlpha = 1 - Math.exp(-7.5 * safeDt);
  zoomOffset += (targetZoomOffset - zoomOffset) * zoomAlpha;

  // Decay sparkle excitement smoothly
  swirlEnergy *= Math.exp(-0.92 * safeDt);
  if (swirlEnergy < 0.002) swirlEnergy = 0;

  burstPulse *= Math.exp(-2.6 * safeDt);
  if (burstPulse < 0.002) burstPulse = 0;

  if (!state.isDragging) {
    idleSinceReleaseSec += safeDt;

    if (isIdle) {
      // Exponential velocity coasting after pointer release
      const velDamp = Math.exp(-3.2 * safeDt);
      yaw += velYaw * safeDt;
      pitch += velPitch * safeDt;
      velYaw *= velDamp;
      velPitch *= velDamp;

      // Softly clamp vertical pitch with velocity cancellation at limits
      if (pitch > ORBIT_MAX_PITCH) {
        pitch = ORBIT_MAX_PITCH;
        if (velPitch > 0) velPitch = 0;
      } else if (pitch < -ORBIT_MAX_PITCH) {
        pitch = -ORBIT_MAX_PITCH;
        if (velPitch < 0) velPitch = 0;
      }

      // Gently re-center vertical pitch back toward subtle studio tilt after coasting
      if (idleSinceReleaseSec > 1.2) {
        const settleAlpha = 1 - Math.exp(-1.1 * safeDt);
        pitch += (0.06 - pitch) * settleAlpha;
      }

      // Smoothly resume luxury slow auto-rotation as user momentum fades
      const autoBlend = clamp((idleSinceReleaseSec - 0.15) / 1.4, 0, 1);
      yaw += ORBIT_AUTO_ROTATE_SPEED * autoBlend * safeDt;
    } else {
      // During dive/reset transitions, settle velocities cleanly toward zero
      const stopDamp = Math.exp(-8 * safeDt);
      velYaw *= stopDamp;
      velPitch *= stopDamp;
      targetZoomOffset *= stopDamp;
    }
  }

  return {
    ...state,
    yaw,
    pitch: clamp(pitch, -ORBIT_MAX_PITCH, ORBIT_MAX_PITCH),
    velYaw,
    velPitch,
    zoomOffset,
    targetZoomOffset,
    swirlEnergy,
    burstPulse,
    idleSinceReleaseSec,
  };
}

/**
 * Updates a single interactive sparkle particle inside the crystal snow globe.
 * Combines swirling orbital drift, snow-globe shake lift, pointer vortex interaction,
 * gentle spring-return to its golden home shell, and hard dome containment.
 */
export function stepSparkleParticle(
  particle: SparkleParticleState,
  opts: SparkleStepOptions
): void {
  const safeDt = sanitizeDt(opts.dt);
  const innerRadius = opts.domeInnerRadius ?? SPARKLE_DOME_INNER_RADIUS;
  const swirl = clamp(opts.swirlEnergy, 0, 1);
  const burst = clamp(opts.burstPulse, 0, 1);

  // 1. Target drifting orbital position inside the crystal dome
  const speedBoost = 1 + swirl * 4.8 + burst * 2.2;
  particle.homeTheta += particle.angularSpeed * speedBoost * safeDt;

  const liftOffset = swirl * 0.18 * Math.sin(opts.elapsedSec * 2.1 + particle.bobPhase);
  const radialBreath = 1 + swirl * 0.08 + Math.sin(opts.elapsedSec * 0.8 + particle.bobPhase) * 0.025;
  const targetR = Math.min(particle.homeRadius * radialBreath, innerRadius * 0.96);
  const targetX = Math.cos(particle.homeTheta) * targetR;
  const targetY =
    particle.homeY +
    Math.sin(opts.elapsedSec * (1.25 + swirl * 1.9) + particle.bobPhase) * particle.bobAmp +
    liftOffset;
  const targetZ = Math.sin(particle.homeTheta) * targetR;

  // 2. Soft spring pull back toward drifting home orbit so sparkles stay evenly distributed
  const springK = 2.6 + (1 - swirl) * 1.1;
  particle.vx += (targetX - particle.x) * springK * safeDt;
  particle.vy += (targetY - particle.y) * springK * safeDt;
  particle.vz += (targetZ - particle.z) * springK * safeDt;

  // 3. Extra tangential snow-globe shake impulse proportional to swirlEnergy
  if (swirl > 0.02) {
    const rHoriz = Math.hypot(particle.x, particle.z);
    if (rHoriz > 0.04) {
      const tx = -particle.z / rHoriz;
      const tz = particle.x / rHoriz;
      const swirlAccel = swirl * 2.4;
      particle.vx += tx * swirlAccel * safeDt;
      particle.vz += tz * swirlAccel * safeDt;
      particle.vy += Math.cos(particle.bobPhase + opts.elapsedSec * 3.2) * swirl * 1.15 * safeDt;
    }
  }

  // 4. Interactive pointer cursor vortex + soft outward ripple inside the globe
  const pointer = opts.pointer;
  if (pointer && pointer.active) {
    const dx = particle.x - pointer.x;
    const dy = particle.y - pointer.y;
    const dz = (particle.z - pointer.z) * 0.65;
    const distSq = dx * dx + dy * dy + dz * dz;
    const influenceRadius = pointer.radius ?? 1.08;

    if (distSq < influenceRadius * influenceRadius) {
      const dist = Math.sqrt(Math.max(distSq, 0.0004));
      const falloff = 1 - dist / influenceRadius;
      const smoothFalloff = falloff * falloff;
      const strength = (pointer.strength ?? 1.0) * smoothFalloff;

      // Radial repulsion ripple away from cursor tip
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;
      particle.vx += nx * strength * 7.8 * safeDt;
      particle.vy += ny * strength * 7.8 * safeDt;
      particle.vz += nz * strength * 5.2 * safeDt;

      // Tangential vortex curl + pointer swipe wake
      particle.vx += (-ny * 4.4 + pointer.vx * 1.15) * strength * safeDt;
      particle.vy += (nx * 4.4 + pointer.vy * 1.15) * strength * safeDt;
    }
  }

  // 5. Viscous crystal-liquid damping
  const drag = Math.exp(-3.4 * safeDt);
  particle.vx *= drag;
  particle.vy *= drag;
  particle.vz *= drag;

  particle.x += particle.vx * safeDt;
  particle.y += particle.vy * safeDt;
  particle.z += particle.vz * safeDt;

  // 6. Strict spherical containment inside the optical glass dome
  const r = Math.hypot(particle.x, particle.y, particle.z);
  if (r > innerRadius) {
    const scale = innerRadius / r;
    const nx = particle.x / r;
    const ny = particle.y / r;
    const nz = particle.z / r;
    particle.x *= scale;
    particle.y *= scale;
    particle.z *= scale;

    // Softly reflect outward radial velocity inward so motes glide along the glass rim
    const vDotN = particle.vx * nx + particle.vy * ny + particle.vz * nz;
    if (vDotN > 0) {
      particle.vx -= 1.35 * vDotN * nx;
      particle.vy -= 1.35 * vDotN * ny;
      particle.vz -= 1.35 * vDotN * nz;
    }
  }
}

/**
 * Allocates a fixed-size ring buffer pool for interactive cursor/touch sparkle trails.
 */
export function createTrailSparklePool(capacity: number = 64): TrailSparklePool {
  const safeCap = Math.max(1, Math.floor(capacity));
  const items: TrailSparkleState[] = [];
  for (let i = 0; i < safeCap; i += 1) {
    items.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: TRAIL_SPARKLE_DEFAULT_LIFETIME_SEC,
      size: 10,
    });
  }
  return { items, cursor: 0 };
}

/**
 * Spawns a luminous trail sparkle at the pointer/touch position inside the crystal dome.
 */
export function spawnTrailSparkle(
  pool: TrailSparklePool,
  params: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz?: number;
    size?: number;
    life?: number;
    domeInnerRadius?: number;
  }
): void {
  if (pool.items.length === 0) return;
  const slot = pool.items[pool.cursor];
  pool.cursor = (pool.cursor + 1) % pool.items.length;

  const innerRadius = params.domeInnerRadius ?? SPARKLE_DOME_INNER_RADIUS;
  let sx = params.x;
  let sy = params.y;
  let sz = params.z;
  const r = Math.hypot(sx, sy, sz);
  if (r > innerRadius * 0.96 && r > 0.0001) {
    const scale = (innerRadius * 0.96) / r;
    sx *= scale;
    sy *= scale;
    sz *= scale;
  }

  slot.active = true;
  slot.x = sx;
  slot.y = sy;
  slot.z = sz;
  slot.vx = clamp(params.vx, -3.5, 3.5);
  slot.vy = clamp(params.vy, -3.5, 3.5);
  slot.vz = clamp(params.vz ?? 0, -2.5, 2.5);
  slot.age = 0;
  slot.life = clamp(params.life ?? TRAIL_SPARKLE_DEFAULT_LIFETIME_SEC, 0.25, 1.8);
  slot.size = clamp(params.size ?? 12, 4, 28);
}

/**
 * Advances all active trail sparkles with liquid drag, gentle upward float, and strict containment.
 * Returns the count of still-active sparkles.
 */
export function stepTrailSparklePool(
  pool: TrailSparklePool,
  dt: number,
  domeInnerRadius: number = SPARKLE_DOME_INNER_RADIUS
): number {
  const safeDt = sanitizeDt(dt);
  const drag = Math.exp(-3.2 * safeDt);
  let activeCount = 0;

  for (let i = 0; i < pool.items.length; i += 1) {
    const s = pool.items[i];
    if (!s.active) continue;

    s.age += safeDt;
    if (s.age >= s.life) {
      s.active = false;
      continue;
    }

    s.vy += 0.28 * safeDt;
    s.vx *= drag;
    s.vy *= drag;
    s.vz *= drag;
    s.x += s.vx * safeDt;
    s.y += s.vy * safeDt;
    s.z += s.vz * safeDt;

    const r = Math.hypot(s.x, s.y, s.z);
    if (r > domeInnerRadius && r > 0.0001) {
      const scale = domeInnerRadius / r;
      s.x *= scale;
      s.y *= scale;
      s.z *= scale;
    }
    activeCount += 1;
  }

  return activeCount;
}
