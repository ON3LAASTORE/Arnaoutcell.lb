import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import {
  type HardwareFinishPreset,
  type HardwareModelKey,
  shouldUseStaticStudioFallback,
} from '../../utils/studioShowcaseData';
import type { PhoneCameraStyle } from '../../utils/mobilePhoneShowcase';
import { createStudioGltfLoader, probeWebGLCapabilities } from './glDetection';
import { createStudioMaterialLibrary, type StudioMaterialLibrary } from './studioMaterials';
import {
  buildHardwareAssembly,
  wrapExternalGltfAssembly,
  type HardwareAssemblyHandle,
} from './hardwareBuilders';

export interface StudioCameraPose {
  azimuth: number;
  elevation: number;
  distance: number;
  explodeAmount: number;
}

export interface StudioPhoneSpec {
  id: string;
  brand: string;
  title: string;
  storageLabel?: string;
  productImageUrl?: string;
  model3dUrl?: string;
  cameraStyle?: PhoneCameraStyle;
  backHex?: string;
}

export interface ProductStudioCanvasProps {
  modelKey: HardwareModelKey;
  finishPreset: HardwareFinishPreset;
  targetPose: StudioCameraPose;
  phoneSpec?: StudioPhoneSpec;
  interactive?: boolean;
  isRtl?: boolean;
  productLabel?: string;
  className?: string;
  heightClassName?: string;
}

let rectAreaInitialized = false;

function ensureRectAreaInit(): void {
  if (!rectAreaInitialized) {
    RectAreaLightUniformsLib.init();
    rectAreaInitialized = true;
  }
}

export const ProductStudioCanvas: React.FC<ProductStudioCanvasProps> = ({
  modelKey,
  finishPreset,
  targetPose,
  phoneSpec,
  interactive = true,
  isRtl = false,
  productLabel = 'ON ALAA Studio Hardware',
  className = '',
  heightClassName = 'h-[380px] sm:h-[460px] lg:h-[540px]',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const glCaps = useMemo(() => probeWebGLCapabilities(), []);
  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const useStaticFallback =
    contextLost ||
    shouldUseStaticStudioFallback({
      webglSupported: glCaps.supported,
      prefersReducedMotion,
    });

  // Mutable refs for live props so WebGLRenderer initializes once cleanly
  const modelKeyRef = useRef<HardwareModelKey>(modelKey);
  const finishRef = useRef<HardwareFinishPreset>(finishPreset);
  const poseRef = useRef<StudioCameraPose>(targetPose);
  const phoneSpecRef = useRef<StudioPhoneSpec | undefined>(phoneSpec);
  const interactiveRef = useRef<boolean>(interactive);
  const reducedMotionRef = useRef<boolean>(prefersReducedMotion);
  const syncTriggerRef = useRef<(() => void) | null>(null);
  const swapModelTriggerRef = useRef<((animateSwitch: boolean) => void) | null>(null);
  const updateSurfaceTriggerRef = useRef<(() => void) | null>(null);

  const prevModelKeyRef = useRef<HardwareModelKey>(modelKey);
  const prevPhoneIdRef = useRef<string | undefined>(phoneSpec?.id);
  const prevCameraStyleRef = useRef<PhoneCameraStyle | undefined>(phoneSpec?.cameraStyle);
  const prevModel3dUrlRef = useRef<string | undefined>(phoneSpec?.model3dUrl);

  modelKeyRef.current = modelKey;
  finishRef.current = finishPreset;
  poseRef.current = targetPose;
  phoneSpecRef.current = phoneSpec;
  interactiveRef.current = interactive;
  reducedMotionRef.current = prefersReducedMotion;

  useEffect(() => {
    const modelChanged = prevModelKeyRef.current !== modelKey;
    const idChanged = prevPhoneIdRef.current !== phoneSpec?.id;
    const styleChanged = prevCameraStyleRef.current !== phoneSpec?.cameraStyle;
    const glbChanged = prevModel3dUrlRef.current !== phoneSpec?.model3dUrl;
    prevModelKeyRef.current = modelKey;
    prevPhoneIdRef.current = phoneSpec?.id;
    prevCameraStyleRef.current = phoneSpec?.cameraStyle;
    prevModel3dUrlRef.current = phoneSpec?.model3dUrl;

    if (modelChanged || idChanged || styleChanged || glbChanged) {
      swapModelTriggerRef.current?.(Boolean(idChanged));
    }
  }, [modelKey, phoneSpec?.id, phoneSpec?.cameraStyle, phoneSpec?.model3dUrl]);

  useEffect(() => {
    updateSurfaceTriggerRef.current?.();
  }, [
    finishPreset,
    phoneSpec?.id,
    phoneSpec?.brand,
    phoneSpec?.title,
    phoneSpec?.storageLabel,
    phoneSpec?.productImageUrl,
    phoneSpec?.backHex,
  ]);

  useEffect(() => {
    syncTriggerRef.current?.();
  }, [
    targetPose.azimuth,
    targetPose.elevation,
    targetPose.distance,
    targetPose.explodeAmount,
  ]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || useStaticFallback) return;

    ensureRectAreaInit();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !glCaps.isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
    } catch {
      setContextLost(true);
      return;
    }

    const dpr = glCaps.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !glCaps.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'pan-y';

    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.92;

    const keyLight = new THREE.DirectionalLight('#FFF3E2', 2.35);
    keyLight.position.set(3.8, 5.2, 4.4);
    keyLight.castShadow = !glCaps.isSoftwareGl;
    if (keyLight.castShadow) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 16;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const fillLight = new THREE.HemisphereLight('#B8DCFF', '#090D16', 0.85);
    scene.add(fillLight);

    const baseRimIntensity = 1.45;
    const rimLight = new THREE.DirectionalLight('#38BDF8', baseRimIntensity);
    rimLight.position.set(-4.2, 2.4, -3.8);
    scene.add(rimLight);

    if (!glCaps.isSoftwareGl) {
      const topSoftbox = new THREE.RectAreaLight('#E6F4FF', 2.2, 4.5, 2.2);
      topSoftbox.position.set(0, 4.2, 1.8);
      topSoftbox.lookAt(0, 0, 0);
      scene.add(topSoftbox);

      const sideSoftbox = new THREE.RectAreaLight('#FFE8CC', 1.4, 2.4, 3.6);
      sideSoftbox.position.set(-4.0, 1.1, 2.2);
      sideSoftbox.lookAt(0, 0, 0);
      scene.add(sideSoftbox);
    }

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.enableRotate = interactiveRef.current;
    controls.enableDamping = !glCaps.isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.autoRotate = false;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.64;
    controls.target.set(0, -0.04, 0);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const materials: StudioMaterialLibrary = createStudioMaterialLibrary(
      finishRef.current,
      glCaps.isSoftwareGl,
      maxAniso
    );

    let assembly: HardwareAssemblyHandle = buildHardwareAssembly(modelKeyRef.current, materials, {
      cameraStyle: phoneSpecRef.current?.cameraStyle,
    });
    scene.add(assembly.group);

    let gltfLoaderHandle: ReturnType<typeof createStudioGltfLoader> | null = null;
    let gltfLoadSeq = 0;

    // Live damped & GSAP transition state
    let currentAzimuth = poseRef.current.azimuth;
    let currentElevation = poseRef.current.elevation;
    let currentDistance = poseRef.current.distance;
    let currentExplode = poseRef.current.explodeAmount;
    let pointerOffsetX = 0;
    let pointerOffsetY = 0;
    let targetPointerX = 0;
    let targetPointerY = 0;
    let userHasDragged = false;
    let isDisposed = false;
    let isVisible = true;
    let rafId = 0;
    let needsFrame = false;
    let lastTime = performance.now();

    const transitionProxy = { spinY: 0, scale: 1, rimBoost: baseRimIntensity };
    let transitionTween: gsap.core.Timeline | null = null;

    const applyCameraFromPose = () => {
      const phi = Math.PI / 2 - (currentElevation + pointerOffsetY * 0.1);
      const clampedPhi = Math.max(0.22, Math.min(Math.PI * 0.68, phi));
      const theta = currentAzimuth + pointerOffsetX * 0.12;
      const sinPhi = Math.sin(clampedPhi);

      camera.position.set(
        controls.target.x + currentDistance * sinPhi * Math.sin(theta),
        controls.target.y + currentDistance * Math.cos(clampedPhi),
        controls.target.z + currentDistance * sinPhi * Math.cos(theta)
      );
      camera.lookAt(controls.target);

      // Subtle cursor-reactive rim light angle sweep
      rimLight.position.set(-4.2 + pointerOffsetX * 1.4, 2.4 + pointerOffsetY * 0.8, -3.8);
    };

    const syncSurfaceAppearance = () => {
      if (isDisposed) return;
      const spec = phoneSpecRef.current;
      if (spec) {
        materials.updatePhoneAppearance(
          {
            id: spec.id,
            brand: spec.brand,
            title: spec.title,
            storageLabel: spec.storageLabel,
            productImageUrl: spec.productImageUrl,
            finishPreset: finishRef.current,
            backHex: spec.backHex,
          },
          () => requestRender()
        );
      } else {
        materials.updateFinish(finishRef.current);
      }
    };

    const syncAfterDrawFence = () => {
      if (!glCaps.isSoftwareGl) return;
      const gl = renderer.getContext();
      if (gl && typeof (gl as WebGL2RenderingContext).fenceSync === 'function') {
        const gl2 = gl as WebGL2RenderingContext;
        const fence = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (fence) {
          gl2.flush();
          gl2.deleteSync(fence);
        }
      }
    };

    const renderFrame = () => {
      if (isDisposed) return;
      assembly.group.scale.setScalar(transitionProxy.scale);
      rimLight.intensity = transitionProxy.rimBoost;
      if (!userHasDragged) {
        assembly.group.rotation.y = transitionProxy.spinY;
        assembly.group.rotation.x = 0;
      } else {
        assembly.group.rotation.y = pointerOffsetX * 0.08 + transitionProxy.spinY;
        assembly.group.rotation.x = -pointerOffsetY * 0.05;
      }
      renderer.render(scene, camera);
      syncAfterDrawFence();
    };

    const resizeToContainer = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderFrame();
    };

    const tick = (now: number) => {
      rafId = 0;
      if (isDisposed) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const target = poseRef.current;
      const lambda = glCaps.isSoftwareGl || reducedMotionRef.current ? 38 : 8.5;

      let active = Boolean(transitionTween && transitionTween.isActive());

      if (
        Math.abs(targetPointerX - pointerOffsetX) > 0.001 ||
        Math.abs(targetPointerY - pointerOffsetY) > 0.001
      ) {
        pointerOffsetX = THREE.MathUtils.damp(pointerOffsetX, targetPointerX, 7.5, dt);
        pointerOffsetY = THREE.MathUtils.damp(pointerOffsetY, targetPointerY, 7.5, dt);
        active = true;
      }

      if (Math.abs(target.explodeAmount - currentExplode) > 0.001) {
        currentExplode = THREE.MathUtils.damp(currentExplode, target.explodeAmount, lambda, dt);
        assembly.applyExplode(currentExplode);
        active = true;
      } else if (currentExplode !== target.explodeAmount) {
        currentExplode = target.explodeAmount;
        assembly.applyExplode(currentExplode);
      }

      if (!userHasDragged) {
        const azDiff = Math.abs(target.azimuth - currentAzimuth);
        const elDiff = Math.abs(target.elevation - currentElevation);
        const distDiff = Math.abs(target.distance - currentDistance);
        if (azDiff > 0.0015 || elDiff > 0.0015 || distDiff > 0.002) {
          currentAzimuth = THREE.MathUtils.damp(currentAzimuth, target.azimuth, lambda, dt);
          currentElevation = THREE.MathUtils.damp(currentElevation, target.elevation, lambda, dt);
          currentDistance = THREE.MathUtils.damp(currentDistance, target.distance, lambda, dt);
          active = true;
        } else {
          currentAzimuth = target.azimuth;
          currentElevation = target.elevation;
          currentDistance = target.distance;
        }
        applyCameraFromPose();
      }

      const controlsMoved = controls.update();
      renderFrame();

      if (isVisible && (active || controlsMoved || needsFrame)) {
        needsFrame = false;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const requestRender = () => {
      if (isDisposed || !isVisible) return;
      needsFrame = true;
      if (!rafId) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const runPhoneSwitchTween = () => {
      if (transitionTween) {
        transitionTween.kill();
        transitionTween = null;
      }
      if (reducedMotionRef.current || glCaps.isSoftwareGl) {
        transitionProxy.spinY = 0;
        transitionProxy.scale = 1;
        transitionProxy.rimBoost = baseRimIntensity;
        requestRender();
        return;
      }
      transitionProxy.spinY = -0.32;
      transitionProxy.scale = 0.91;
      transitionProxy.rimBoost = 2.65;

      transitionTween = gsap.timeline({
        onUpdate: () => requestRender(),
        onComplete: () => {
          transitionProxy.spinY = 0;
          transitionProxy.scale = 1;
          transitionProxy.rimBoost = baseRimIntensity;
          transitionTween = null;
          requestRender();
        },
      });
      transitionTween
        .to(transitionProxy, {
          spinY: 0,
          scale: 1,
          duration: 0.42,
          ease: 'power3.out',
        })
        .to(
          transitionProxy,
          {
            rimBoost: baseRimIntensity,
            duration: 0.5,
            ease: 'power2.out',
          },
          0.08
        );
    };

    const replaceAssembly = (nextHandle: HardwareAssemblyHandle) => {
      scene.remove(assembly.group);
      assembly.dispose();
      assembly = nextHandle;
      assembly.applyExplode(currentExplode);
      scene.add(assembly.group);
      userHasDragged = false;
      requestRender();
    };

    const loadCurrentPhoneOrProcedural = (animateSwitch: boolean) => {
      if (isDisposed) return;
      const activeSeq = ++gltfLoadSeq;
      const spec = phoneSpecRef.current;

      // Always ensure crisp procedural chassis is shown synchronously first
      const procHandle = buildHardwareAssembly(modelKeyRef.current, materials, {
        cameraStyle: spec?.cameraStyle,
      });
      replaceAssembly(procHandle);
      syncSurfaceAppearance();

      if (animateSwitch) {
        runPhoneSwitchTween();
      }

      const model3dUrl = spec?.model3dUrl?.trim();
      if (model3dUrl) {
        if (!gltfLoaderHandle) {
          gltfLoaderHandle = createStudioGltfLoader();
        }
        gltfLoaderHandle.loader.load(
          model3dUrl,
          (gltf) => {
            if (isDisposed || activeSeq !== gltfLoadSeq) {
              // Discard stale loaded scene cleanly
              const tmp = wrapExternalGltfAssembly(gltf.scene, materials);
              tmp.dispose();
              return;
            }
            const wrapped = wrapExternalGltfAssembly(gltf.scene, materials);
            replaceAssembly(wrapped);
          },
          undefined,
          () => {
            // Keep procedural smartphone chassis seamlessly when .glb fails or offline
          }
        );
      }
    };

    syncTriggerRef.current = () => {
      userHasDragged = false;
      assembly.group.rotation.set(0, 0, 0);
      requestRender();
    };

    swapModelTriggerRef.current = (animateSwitch: boolean) => {
      loadCurrentPhoneOrProcedural(animateSwitch);
    };

    updateSurfaceTriggerRef.current = () => {
      syncSurfaceAppearance();
      requestRender();
    };

    const handleControlStart = () => {
      userHasDragged = true;
      requestRender();
    };

    const handleControlChange = () => {
      requestRender();
    };

    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    const handlePointerMove = (e: PointerEvent) => {
      if (reducedMotionRef.current || e.pointerType === 'touch') return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      targetPointerX = THREE.MathUtils.clamp(nx, -1, 1);
      targetPointerY = THREE.MathUtils.clamp(-ny, -1, 1);
      requestRender();
    };

    const handlePointerLeave = () => {
      targetPointerX = 0;
      targetPointerY = 0;
      requestRender();
    };

    container.addEventListener('pointermove', handlePointerMove, { passive: true });
    container.addEventListener('pointerleave', handlePointerLeave, { passive: true });

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
      requestRender();
    };

    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver = new ResizeObserver(() => {
      resizeToContainer();
    });
    resizeObserver.observe(container);

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (!entry) return;
              isVisible = entry.isIntersecting;
              if (isVisible) {
                requestRender();
              } else if (rafId) {
                window.cancelAnimationFrame(rafId);
                rafId = 0;
              }
            },
            { rootMargin: '120px 0px' }
          )
        : null;
    intersectionObserver?.observe(container);

    // Initialize initial phone texture / .glb check & render
    loadCurrentPhoneOrProcedural(false);
    applyCameraFromPose();
    assembly.applyExplode(currentExplode);
    controls.update();
    resizeToContainer();
    requestRender();

    return () => {
      isDisposed = true;
      gltfLoadSeq += 1;
      syncTriggerRef.current = null;
      swapModelTriggerRef.current = null;
      updateSurfaceTriggerRef.current = null;

      if (transitionTween) {
        transitionTween.kill();
        transitionTween = null;
      }
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver?.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      container.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerleave', handlePointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      controls.dispose();
      gltfLoaderHandle?.dispose();
      scene.remove(assembly.group);
      assembly.dispose();
      materials.dispose();
      envRT.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [glCaps.isSoftwareGl, useStaticFallback]);

  const explodePct = Math.round(targetPose.explodeAmount * 100);
  const stateSignature = `${phoneSpec?.id || modelKey}|${finishPreset.id}|${phoneSpec?.cameraStyle || 'tri-pro'}|${targetPose.explodeAmount.toFixed(2)}`;

  return (
    <div
      data-testid="studio-3d-canvas"
      data-studio-state={stateSignature}
      className={`relative w-full ${heightClassName} rounded-2xl overflow-hidden bg-[#060A13] border border-[#1E293B] select-none ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(0, 122, 255, 0.16) 0%, rgba(14, 23, 38, 0.45) 44%, rgba(6, 10, 19, 0.96) 80%)',
        }}
      />

      {!useStaticFallback ? (
        <div
          ref={mountRef}
          aria-label={productLabel}
          role="img"
          className="relative z-10 w-full h-full cursor-grab active:cursor-grabbing"
        />
      ) : (
        <div
          role="img"
          aria-label={productLabel}
          className="relative z-10 w-full h-full flex flex-col items-center justify-center p-8 text-center"
        >
          <div
            className="w-44 h-44 sm:w-52 sm:h-52 rounded-3xl border border-white/15 flex items-center justify-center shadow-2xl overflow-hidden"
            style={{
              background: `linear-gradient(145deg, ${finishPreset.bodyHex}33 0%, ${finishPreset.secondaryHex}EE 100%)`,
            }}
          >
            {phoneSpec?.productImageUrl ? (
              <img
                src={phoneSpec.productImageUrl}
                alt={productLabel}
                className="w-full h-full object-contain p-3"
              />
            ) : (
              <div className="space-y-2 px-4">
                <div
                  className="w-14 h-1.5 rounded-full mx-auto"
                  style={{ backgroundColor: finishPreset.accentHex }}
                />
                <p className="font-mono text-xs uppercase tracking-widest text-slate-300">
                  {phoneSpec?.brand || modelKey.replace('-', ' ')}
                </p>
                <p className="text-sm font-semibold text-white">
                  {isRtl ? finishPreset.labelAr : finishPreset.labelEn}
                </p>
              </div>
            )}
          </div>
          <p className="mt-4 text-xs text-slate-400 max-w-xs">
            {isRtl
              ? 'وضع العرض الثابت عالي الكفاءة مفعّل لهذا المتصفح.'
              : 'Static studio preview active for reduced-motion or low-power hardware.'}
          </p>
        </div>
      )}

      <div
        className={`pointer-events-none absolute top-3.5 ${
          isRtl ? 'right-3.5' : 'left-3.5'
        } z-20 flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#0B1120]/90 border border-white/10 text-[11px] font-mono tracking-wide text-slate-300`}
      >
        <span
          className="w-2.5 h-2.5 rounded-sm border border-white/25"
          style={{ backgroundColor: finishPreset.bodyHex }}
        />
        <span>{isRtl ? finishPreset.labelAr : finishPreset.labelEn}</span>
        {explodePct > 0 && (
          <span className="text-[#38BDF8] tabular-nums">
            {isRtl ? `تفكيك ${explodePct}%` : `EXPLODED ${explodePct}%`}
          </span>
        )}
      </div>

      {interactive && !useStaticFallback && (
        <div
          className={`pointer-events-none absolute top-3.5 ${
            isRtl ? 'left-3.5' : 'right-3.5'
          } z-20 hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B1120]/90 border border-white/10 text-[11px] text-slate-400`}
        >
          <span>{isRtl ? 'اسحب لتدوير المجسم' : 'Drag to orbit 360°'}</span>
        </div>
      )}
    </div>
  );
};
