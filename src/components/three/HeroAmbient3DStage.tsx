import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { probeWebGLCapabilities } from './glDetection';
import {
  computeResponsiveFrameDensity,
  shouldEnableInteractive3D,
  Visual3DMode,
} from '../../utils/visualEffectsHelpers';

interface HeroAmbient3DStageProps {
  className?: string;
}

// Pre-allocated scratch helpers at module scope (zero GC inside animation loop)
const _dummy = new THREE.Object3D();
const _baseColor = new THREE.Color();

export const HeroAmbient3DStage: React.FC<HeroAmbient3DStageProps> = ({
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasMountRef = useRef<HTMLDivElement>(null);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [contextLost, setContextLost] = useState(false);

  const webglReportRef = useRef(probeWebGLCapabilities());
  const mode: Visual3DMode = shouldEnableInteractive3D({
    webglSupported: webglReportRef.current.supported,
    prefersReducedMotion,
    contextLost,
  });

  // Track OS reduced-motion preference dynamically
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => setPrefersReducedMotion(mq.matches);
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Mount Three.js renderer once while in webgl mode; cleanly tear down on fallback/unmount
  useEffect(() => {
    if (mode !== 'webgl') return;
    const container = containerRef.current;
    const mountEl = canvasMountRef.current;
    if (!container || !mountEl) return;

    const { isSoftwareGl } = probeWebGLCapabilities();
    let disposed = false;
    let isVisible = true;
    let frameId = 0;
    let pollTimerId = 0;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setContextLost(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = false;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

    const rect = container.getBoundingClientRect();
    const initialWidth = Math.max(rect.width || window.innerWidth, 320);
    const initialHeight = Math.max(rect.height || 640, 320);
    renderer.setSize(initialWidth, initialHeight, false);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.pointerEvents = 'none';
    mountEl.innerHTML = '';
    mountEl.appendChild(canvas);

    const scene = new THREE.Scene();

    // Procedural Studio RoomEnvironment reflection so metallic & glass accents shimmer naturally
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnvironment = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnvironment, 0.04);
    scene.environment = envTarget.texture;
    roomEnvironment.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(40, initialWidth / initialHeight, 0.1, 45);
    camera.position.set(0, 0, 8.4);

    // Warm/cool studio contrast matching ON ALAA STORE hero violet/blue tones
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e1b4b, 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf5d0fe, 1.15);
    keyLight.position.set(4, 5, 6);
    scene.add(keyLight);

    const violetAccentLight = new THREE.PointLight(0xa855f7, 2.2, 16);
    violetAccentLight.position.set(2.8, 1.2, 2.2);
    scene.add(violetAccentLight);

    const cyanAccentLight = new THREE.PointLight(0x38bdf8, 1.8, 14);
    cyanAccentLight.position.set(-2.5, -1.4, 2.6);
    scene.add(cyanAccentLight);

    // Composite 6-part Orbital Sculpture Group
    const sculptureGroup = new THREE.Group();
    scene.add(sculptureGroup);

    const geometriesToDispose: THREE.BufferGeometry[] = [];
    const materialsToDispose: THREE.Material[] = [];

    // 1. Primary outer titanium-violet ring
    const outerRingGeo = new THREE.TorusGeometry(2.25, 0.012, 16, 72);
    const outerRingMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      metalness: 0.9,
      roughness: 0.22,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.78,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.set(Math.PI * 0.34, Math.PI * 0.16, 0);
    sculptureGroup.add(outerRing);
    geometriesToDispose.push(outerRingGeo);
    materialsToDispose.push(outerRingMat);

    // 2. Secondary cyan orbital ring
    const innerRingGeo = new THREE.TorusGeometry(1.68, 0.009, 16, 64);
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      metalness: 0.88,
      roughness: 0.25,
      emissive: 0x0369a1,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.72,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.set(-Math.PI * 0.26, Math.PI * 0.35, 0);
    sculptureGroup.add(innerRing);
    geometriesToDispose.push(innerRingGeo);
    materialsToDispose.push(innerRingMat);

    // 3. Translucent crystal prism shell (software-GL safe transparency)
    const crystalGeo = new THREE.OctahedronGeometry(0.68, 0);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8b4fe,
      metalness: 0.1,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      ior: 1.52,
      transmission: isSoftwareGl ? 0 : 0.72,
      thickness: 0.65,
      transparent: true,
      opacity: isSoftwareGl ? 0.36 : 0.92,
      depthWrite: false,
    });
    const crystalShell = new THREE.Mesh(crystalGeo, crystalMat);
    sculptureGroup.add(crystalShell);
    geometriesToDispose.push(crystalGeo);
    materialsToDispose.push(crystalMat);

    // 4. Inner brushed sky-blue alloy core
    const coreGeo = new THREE.OctahedronGeometry(0.34, 0);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x007aff,
      metalness: 0.92,
      roughness: 0.36,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.4,
    });
    const innerCore = new THREE.Mesh(coreGeo, coreMat);
    sculptureGroup.add(innerCore);
    geometriesToDispose.push(coreGeo);
    materialsToDispose.push(coreMat);

    // 5 & 6. Orbital beacon satellites
    const satGeo = new THREE.IcosahedronGeometry(0.085, 1);
    const satMatViolet = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      metalness: 0.85,
      roughness: 0.18,
      emissive: 0xa855f7,
      emissiveIntensity: 0.5,
    });
    const satMatCyan = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      metalness: 0.85,
      roughness: 0.18,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.45,
    });
    const satViolet = new THREE.Mesh(satGeo, satMatViolet);
    satViolet.position.set(2.35, 0, 0);
    outerRing.add(satViolet);

    const satCyan = new THREE.Mesh(satGeo, satMatCyan);
    satCyan.position.set(-1.75, 0, 0);
    innerRing.add(satCyan);

    geometriesToDispose.push(satGeo);
    materialsToDispose.push(satMatViolet, satMatCyan);

    // Instanced subtle star/crystal dust field (zero per-frame allocations)
    const particleCount = 44;
    const particleGeo = new THREE.OctahedronGeometry(0.032, 0);
    const particleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.65,
      roughness: 0.32,
      transparent: true,
      opacity: 0.7,
    });
    const particles = new THREE.InstancedMesh(particleGeo, particleMat, particleCount);
    particles.frustumCulled = false;

    const particleSeeds = Array.from({ length: particleCount }, (_, i) => {
      const theta = (i / particleCount) * Math.PI * 2;
      const radius = 2.6 + ((i * 7) % 13) * 0.24;
      const y = (((i * 11) % 19) - 9) * 0.22;
      const z = (((i * 5) % 9) - 4) * 0.45 - 1.2;
      const scale = 0.7 + ((i * 3) % 5) * 0.14;
      const tint = i % 3 === 0 ? 0x38bdf8 : i % 2 === 0 ? 0xc084fc : 0xe879f9;
      _baseColor.setHex(tint);
      particles.setColorAt(i, _baseColor);
      return { theta, radius, y, z, scale };
    });

    if (particles.instanceColor) {
      particles.instanceColor.needsUpdate = true;
    }
    scene.add(particles);
    geometriesToDispose.push(particleGeo);
    materialsToDispose.push(particleMat);

    // Responsive positioning across 360px -> 8K screens (frames cleanly behind the right spotlight card)
    const applyLayoutForWidth = (w: number, h: number) => {
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);

      const density = computeResponsiveFrameDensity(w);
      if (density === 'mobile-compact' || density === 'tablet') {
        sculptureGroup.position.set(0, 0.52, -0.9);
        sculptureGroup.scale.setScalar(0.72);
      } else if (density === 'ultrawide-8k' || density === 'qhd-4k') {
        sculptureGroup.position.set(2.25, 0.05, -0.45);
        sculptureGroup.scale.setScalar(1.06);
      } else {
        sculptureGroup.position.set(2.08, 0.05, -0.5);
        sculptureGroup.scale.setScalar(0.92);
      }
    };
    applyLayoutForWidth(initialWidth, initialHeight);

    // Pre-compile shaders on hardware GPUs (skipped on software WebGL per threejs skill)
    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Non-fatal pre-warm guard
      }
    }

    // Subtle pointer parallax target stored in mutable scalar refs
    let targetPointerX = 0;
    let targetPointerY = 0;
    let currentPointerX = 0;
    let currentPointerY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const vw = Math.max(window.innerWidth, 1);
      const vh = Math.max(window.innerHeight, 1);
      targetPointerX = (e.clientX / vw) * 2 - 1;
      targetPointerY = (e.clientY / vh) * 2 - 1;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) setContextLost(true);
    };
    const handleContextRestored = () => {
      if (!disposed) setContextLost(false);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry || disposed) return;
            const nextW = Math.max(entry.contentRect.width, 320);
            const nextH = Math.max(entry.contentRect.height, 320);
            applyLayoutForWidth(nextW, nextH);
          })
        : null;
    resizeObserver?.observe(container);

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (!entry) return;
              const wasVisible = isVisible;
              isVisible = entry.isIntersecting;
              if (!wasVisible && isVisible && !disposed && document.visibilityState === 'visible') {
                scheduleNext();
              }
            },
            { threshold: 0.02 }
          )
        : null;
    intersectionObserver?.observe(container);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isVisible && !disposed) {
        scheduleNext();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Software WebGL GPU-sync pacing helper per threejs/SKILL.md
    function afterDraw(cb: () => void) {
      if (disposed) return;
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
            if (state === gl.UNSIGNALED) {
              pollTimerId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              pollTimerId = window.setTimeout(cb, 80);
            }
          };
          pollTimerId = window.setTimeout(poll, 5);
          return;
        }
      } catch {
        // Fallback when WebGL1 fenceSync unavailable
      }
      pollTimerId = window.setTimeout(cb, 80);
    }

    let lastTimestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let elapsedTotal = 0;

    function scheduleNext() {
      if (disposed || !isVisible || document.visibilityState !== 'visible') return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    }

    function tick() {
      if (disposed || !isVisible || document.visibilityState !== 'visible') return;

      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const delta = Math.min(Math.max((nowMs - lastTimestampMs) / 1000, 0.001), 0.1);
      lastTimestampMs = nowMs;
      elapsedTotal += delta;

      // Exponential smoothing for cursor parallax (zero abrupt snaps)
      currentPointerX = THREE.MathUtils.damp(currentPointerX, targetPointerX, 4.2, delta);
      currentPointerY = THREE.MathUtils.damp(currentPointerY, targetPointerY, 4.2, delta);

      sculptureGroup.rotation.y = currentPointerX * 0.22 + Math.sin(elapsedTotal * 0.35) * 0.12;
      sculptureGroup.rotation.x = currentPointerY * 0.14 + Math.cos(elapsedTotal * 0.28) * 0.06;

      outerRing.rotation.z = elapsedTotal * 0.14;
      innerRing.rotation.z = -elapsedTotal * 0.2;
      crystalShell.rotation.y = elapsedTotal * 0.28;
      crystalShell.rotation.x = Math.sin(elapsedTotal * 0.4) * 0.2;
      innerCore.rotation.y = -elapsedTotal * 0.42;

      for (let i = 0; i < particleSeeds.length; i += 1) {
        const seed = particleSeeds[i];
        const angle = seed.theta + elapsedTotal * 0.045;
        _dummy.position.set(
          Math.cos(angle) * seed.radius + currentPointerX * 0.2,
          seed.y + Math.sin(elapsedTotal * 0.6 + i) * 0.08 - currentPointerY * 0.15,
          seed.z
        );
        _dummy.rotation.set(elapsedTotal * 0.3 + i, elapsedTotal * 0.25, 0);
        _dummy.scale.setScalar(seed.scale);
        _dummy.updateMatrix();
        particles.setMatrixAt(i, _dummy.matrix);
      }
      particles.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);
      scheduleNext();
    }

    // Initial render immediately so screenshot & initial paint show full depth
    renderer.render(scene, camera);
    scheduleNext();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(pollTimerId);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();

      geometriesToDispose.forEach((geo) => geo.dispose());
      materialsToDispose.forEach((mat) => mat.dispose());
      envTarget.dispose();
      renderer.dispose();
      mountEl.innerHTML = '';
    };
  }, [mode]);

  return (
    <div
      ref={containerRef}
      data-testid="hero-ambient-3d-stage"
      data-3d-mode={mode}
      aria-hidden="true"
      className={`absolute inset-0 overflow-hidden pointer-events-none select-none z-[1] ${className}`}
    >
      {/* Non-WebGL / Reduced-Motion Atmospheric CSS Fallback (always present underneath for zero flash) */}
      <div
        data-testid="hero-ambient-3d-fallback"
        className="oaa-hero-orbit-fallback absolute inset-0 pointer-events-none"
      >
        <div className="hidden lg:block absolute right-14 top-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full border border-purple-400/15 bg-gradient-to-br from-purple-500/[0.06] via-transparent to-sky-400/[0.06]" />
        <div className="hidden lg:block absolute right-28 top-1/2 -translate-y-1/2 w-[380px] h-[380px] rounded-full border border-sky-400/15" />
      </div>

      {/* Dedicated isolated WebGL canvas mount node (no React sibling overlays inside) */}
      {mode === 'webgl' && (
        <div
          ref={canvasMountRef}
          data-testid="hero-ambient-3d-canvas-wrap"
          className="absolute inset-0 pointer-events-none"
        />
      )}
    </div>
  );
};
