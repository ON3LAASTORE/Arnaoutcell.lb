import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Product } from '../../types';
import { probeWebGLCapabilities } from './glDetection';
import {
  SURPRISE_DIVE_DURATION_MS,
  SURPRISE_MAX_GLOBE_TILES,
  SURPRISE_RESET_DURATION_MS,
  SphereTileLayout,
  SurpriseOverlayPhase,
  computeFibonacciSphereAndGridLayout,
  easeInOutCubic,
} from '../../utils/surpriseMeHelpers';
import {
  GlobeOrbitState,
  OrbitKeyboardAction,
  SPARKLE_DOME_INNER_RADIUS,
  SparkleParticleState,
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
} from '../../utils/surpriseGlobePhysics';

export interface SurpriseGlobeSceneProps {
  tileProducts: readonly Product[];
  phase: SurpriseOverlayPhase;
  onGlobeClick: () => void;
  onDiveProgress?: (progress: number) => void;
  onDiveComplete: () => void;
  onResetComplete: () => void;
  onContextLost: () => void;
  ariaLabel: string;
}

// Module-scoped scratch helpers to keep the render loop allocation-free
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _identityQuat = new THREE.Quaternion();
const _lookMat = new THREE.Matrix4();
const _invAssemblyMat = new THREE.Matrix4();
const _dummyObj = new THREE.Object3D();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _hitPlane = new THREE.Plane();
const _globeCenterWorld = new THREE.Vector3();

const CAMERA_REST_Z = 8.95;
const CAMERA_DIVE_Z = 2.65;
const CAMERA_REST_FOV = 40;
const CAMERA_DIVE_FOV = 52;
const GLOBE_CENTER_Y = 0.52;

function createRoundedCardCanvasTexture(
  title: string,
  maxAnisotropy: number,
  img?: HTMLImageElement
): THREE.CanvasTexture {
  const width = 192;
  const height = 224;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Clear transparent corners
    ctx.clearRect(0, 0, width, height);

    // Rounded luxury studio print frame
    const r = 18;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(width - r, 0);
    ctx.quadraticCurveTo(width, 0, width, r);
    ctx.lineTo(width, height - r);
    ctx.quadraticCurveTo(width, height, width - r, height);
    ctx.lineTo(r, height);
    ctx.quadraticCurveTo(0, height, 0, height - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.save();
    ctx.clip();

    // Pure white editorial card background so studio photos blend cleanly
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      // Draw product image centered with comfortable editorial margin
      const pad = 16;
      const availW = width - pad * 2;
      const availH = height - pad * 2;
      const scale = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      const drawX = (width - drawW) / 2;
      const drawY = (height - drawH) / 2;
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
    } else {
      // Stylized obsidian/champagne placeholder monogram until image arrives or on load error
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#0F172A');
      grad.addColorStop(1, '#1E293B');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(216, 185, 122, 0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(18, 18, width - 36, height - 36);

      const initials = (title || 'OA')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('');
      ctx.fillStyle = '#E5CFA0';
      ctx.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials || 'OA', width / 2, height / 2);
    }

    ctx.restore();

    // Subtle hairline champagne inner rim
    ctx.strokeStyle = img ? 'rgba(15, 23, 42, 0.12)' : 'rgba(216, 185, 122, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r, 1);
    ctx.lineTo(width - r, 1);
    ctx.quadraticCurveTo(width - 1, 1, width - 1, r);
    ctx.lineTo(width - 1, height - r);
    ctx.quadraticCurveTo(width - 1, height - 1, width - r, height - 1);
    ctx.lineTo(r, height - 1);
    ctx.quadraticCurveTo(1, height - 1, 1, height - r);
    ctx.lineTo(1, r);
    ctx.quadraticCurveTo(1, 1, r, 1);
    ctx.closePath();
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(4, maxAnisotropy || 1);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function normalizeAngleShort(angle: number): number {
  const twoPi = Math.PI * 2;
  let wrapped = ((angle + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
  if (wrapped < -Math.PI) wrapped += twoPi;
  return wrapped;
}

export const SurpriseGlobeScene: React.FC<SurpriseGlobeSceneProps> = ({
  tileProducts,
  phase,
  onGlobeClick,
  onDiveProgress,
  onDiveComplete,
  onResetComplete,
  onContextLost,
  ariaLabel,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasMountRef = useRef<HTMLDivElement>(null);

  // Store changing React props/callbacks in refs so the WebGL renderer mounts once cleanly
  const phaseRef = useRef<SurpriseOverlayPhase>(phase);
  const onGlobeClickRef = useRef(onGlobeClick);
  const onDiveProgressRef = useRef(onDiveProgress);
  const onDiveCompleteRef = useRef(onDiveComplete);
  const onResetCompleteRef = useRef(onResetComplete);
  const onContextLostRef = useRef(onContextLost);

  phaseRef.current = phase;
  onGlobeClickRef.current = onGlobeClick;
  onDiveProgressRef.current = onDiveProgress;
  onDiveCompleteRef.current = onDiveComplete;
  onResetCompleteRef.current = onResetComplete;
  onContextLostRef.current = onContextLost;

  // Track phase transition timestamp cleanly inside the animation loop
  const transitionRef = useRef<{
    mode: 'idle' | 'diving' | 'resetting' | 'revealed';
    startMs: number;
    lastProgressReported: number;
    diveStartYaw: number;
    diveStartPitch: number;
    diveStartZoom: number;
  }>({
    mode: 'idle',
    startMs: 0,
    lastProgressReported: 0,
    diveStartYaw: 0,
    diveStartPitch: 0.06,
    diveStartZoom: 0,
  });

  // Callbacks assigned inside WebGL effect for reliable loop resume, dive burst, & keyboard orbit
  const kickLoopRef = useRef<(() => void) | null>(null);
  const onEnterDiveRef = useRef<(() => void) | null>(null);
  const onKeyboardOrbitRef = useRef<((action: OrbitKeyboardAction) => void) | null>(null);

  useEffect(() => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (phase === 'diving' && transitionRef.current.mode !== 'diving') {
      transitionRef.current = {
        ...transitionRef.current,
        mode: 'diving',
        startMs: now,
        lastProgressReported: -1,
      };
      onEnterDiveRef.current?.();
      kickLoopRef.current?.();
    } else if (phase === 'resetting' && transitionRef.current.mode !== 'resetting') {
      transitionRef.current = {
        ...transitionRef.current,
        mode: 'resetting',
        startMs: now,
        lastProgressReported: -1,
      };
      kickLoopRef.current?.();
    } else if (phase === 'revealed') {
      transitionRef.current.mode = 'revealed';
    } else if (phase === 'globe') {
      transitionRef.current = {
        ...transitionRef.current,
        mode: 'idle',
        startMs: now,
        lastProgressReported: -1,
      };
      kickLoopRef.current?.();
    }
  }, [phase]);

  const tileLayoutRef = useRef<SphereTileLayout[]>([]);
  tileLayoutRef.current = computeFibonacciSphereAndGridLayout(
    tileProducts.slice(0, SURPRISE_MAX_GLOBE_TILES),
    {
      radius: 1.56,
      gridCols: 8,
      tileSpacingX: 0.64,
      tileSpacingY: 0.74,
      gridZ: 0.55,
    }
  );

  // One-time WebGL setup & guaranteed disposal on unmount
  useEffect(() => {
    const container = containerRef.current;
    const mountEl = canvasMountRef.current;
    if (!container || !mountEl) return;

    const { supported, isSoftwareGl } = probeWebGLCapabilities();
    if (!supported) {
      onContextLostRef.current();
      return;
    }

    let disposed = false;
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
      onContextLostRef.current();
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = false;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

    const rect = container.getBoundingClientRect();
    const initialW = Math.max(rect.width || window.innerWidth, 320);
    const initialH = Math.max(rect.height || window.innerHeight, 320);
    renderer.setSize(initialW, initialH, false);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    mountEl.innerHTML = '';
    mountEl.appendChild(canvas);

    const scene = new THREE.Scene();

    // Procedural Studio RoomEnvironment reflection for luxury crystal & brushed gold highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnvironment = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnvironment, 0.04);
    scene.environment = envTarget.texture;
    roomEnvironment.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(CAMERA_REST_FOV, initialW / initialH, 0.1, 60);
    camera.position.set(0, 0.2, CAMERA_REST_Z);
    camera.lookAt(0, GLOBE_CENTER_Y - 0.12, 0);

    // Warm/cool editorial studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1a1510, 0.92);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.45);
    keyLight.position.set(4.5, 6.2, 5.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.85);
    rimLight.position.set(-5.0, 2.8, -4.5);
    scene.add(rimLight);

    const champagneGlow = new THREE.PointLight(0xe5cfa0, 1.9, 14);
    champagneGlow.position.set(0, -1.6, 2.6);
    scene.add(champagneGlow);

    // Track disposable GPU resources strictly
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    // Root sculpture assembly (pedestal + crystal shell + meridian ring + tiles + sparkles)
    const globeAssembly = new THREE.Group();
    globeAssembly.position.set(0, GLOBE_CENTER_Y, 0);
    scene.add(globeAssembly);

    // ------------------------------------------------------------------
    // 1. COMPOSITE LUXURY PEDESTAL BASE (multi-part Lathe + collar + mirror plinth + 24 brass pins)
    // ------------------------------------------------------------------
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(0, -2.02, 0);
    globeAssembly.add(pedestalGroup);

    // Turned stepped obsidian stone base
    const baseProfile = [
      new THREE.Vector2(0.0, -0.78),
      new THREE.Vector2(1.76, -0.78),
      new THREE.Vector2(1.82, -0.72),
      new THREE.Vector2(1.78, -0.56),
      new THREE.Vector2(1.56, -0.44),
      new THREE.Vector2(1.42, -0.26),
      new THREE.Vector2(1.48, -0.14),
      new THREE.Vector2(1.38, 0.0),
      new THREE.Vector2(0.0, 0.0),
    ];
    const baseGeo = new THREE.LatheGeometry(baseProfile, 56);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x0b1120,
      metalness: 0.18,
      roughness: 0.68,
      transparent: true,
      opacity: 1,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    pedestalGroup.add(baseMesh);
    geometries.push(baseGeo);
    materials.push(baseMat);

    // Brushed champagne-gold bezel collar
    const collarGeo = new THREE.TorusGeometry(1.42, 0.048, 18, 64);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd8b97a,
      metalness: 0.94,
      roughness: 0.2,
      transparent: true,
      opacity: 1,
    });
    const collarMesh = new THREE.Mesh(collarGeo, goldMat);
    collarMesh.rotation.x = Math.PI / 2;
    collarMesh.position.y = -0.05;
    pedestalGroup.add(collarMesh);
    geometries.push(collarGeo);
    materials.push(goldMat);

    // Lower hairline gold trim band
    const lowerTrimGeo = new THREE.TorusGeometry(1.76, 0.018, 12, 64);
    const lowerTrim = new THREE.Mesh(lowerTrimGeo, goldMat);
    lowerTrim.rotation.x = Math.PI / 2;
    lowerTrim.position.y = -0.57;
    pedestalGroup.add(lowerTrim);
    geometries.push(lowerTrimGeo);

    // Recessed inner mirror plinth disk
    const plinthDiskGeo = new THREE.CylinderGeometry(1.34, 1.34, 0.04, 48);
    const plinthDiskMat = new THREE.MeshStandardMaterial({
      color: 0x162238,
      metalness: 0.86,
      roughness: 0.22,
      transparent: true,
      opacity: 1,
    });
    const plinthDisk = new THREE.Mesh(plinthDiskGeo, plinthDiskMat);
    plinthDisk.position.y = 0.015;
    pedestalGroup.add(plinthDisk);
    geometries.push(plinthDiskGeo);
    materials.push(plinthDiskMat);

    // 24 tiny brass rim studs (InstancedMesh)
    const pinCount = 24;
    const pinGeo = new THREE.SphereGeometry(0.022, 8, 8);
    const pinMat = new THREE.MeshStandardMaterial({
      color: 0xf1dfb4,
      metalness: 0.95,
      roughness: 0.16,
      transparent: true,
      opacity: 1,
    });
    const pinMesh = new THREE.InstancedMesh(pinGeo, pinMat, pinCount);
    for (let i = 0; i < pinCount; i += 1) {
      const a = (i / pinCount) * Math.PI * 2;
      _dummyObj.position.set(Math.cos(a) * 1.46, -0.15, Math.sin(a) * 1.46);
      _dummyObj.scale.setScalar(1);
      _dummyObj.updateMatrix();
      pinMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    pinMesh.instanceMatrix.needsUpdate = true;
    pinMesh.computeBoundingSphere();
    pedestalGroup.add(pinMesh);
    geometries.push(pinGeo);
    materials.push(pinMat);

    // ------------------------------------------------------------------
    // 2. ROTATING PRODUCT TILES GROUP (up to 40 Fibonacci sphere tiles)
    // ------------------------------------------------------------------
    const tilesGroup = new THREE.Group();
    globeAssembly.add(tilesGroup);

    const tileGeo = new THREE.PlaneGeometry(0.46, 0.54);
    geometries.push(tileGeo);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const layout = tileLayoutRef.current;

    // Cache loaded/fallback canvas textures per unique imageUrl so we fetch once per asset
    const textureByUrl = new Map<string, THREE.CanvasTexture>();
    const pendingImages: HTMLImageElement[] = [];

    interface TileEntry {
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      spherePos: THREE.Vector3;
      gridPos: THREE.Vector3;
      sphereQuat: THREE.Quaternion;
      staggerDelay: number;
    }

    const tileEntries: TileEntry[] = [];

    for (let i = 0; i < layout.length; i += 1) {
      const item = layout[i];
      let tex = textureByUrl.get(item.imageUrl);
      if (!tex) {
        tex = createRoundedCardCanvasTexture(item.title, maxAniso);
        textureByUrl.set(item.imageUrl, tex);
        textures.push(tex);

        // Async-load real thumbnail into the shared canvas texture
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.referrerPolicy = 'no-referrer';
        const targetUrl = item.imageUrl;
        const targetTitle = item.title;
        img.onload = () => {
          if (disposed) return;
          const nextTex = createRoundedCardCanvasTexture(targetTitle, maxAniso, img);
          textures.push(nextTex);
          for (const entry of tileEntries) {
            if (layout[entry.mesh.userData.tileIndex as number]?.imageUrl === targetUrl) {
              entry.mat.map = nextTex;
              entry.mat.needsUpdate = true;
            }
          }
          textureByUrl.set(targetUrl, nextTex);
        };
        img.onerror = () => {
          // Keep stylized obsidian/champagne monogram fallback card if thumbnail fails to load
        };
        img.src = targetUrl;
        pendingImages.push(img);
      }

      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
      });
      materials.push(mat);

      const mesh = new THREE.Mesh(tileGeo, mat);
      mesh.userData.tileIndex = i;
      const spherePos = new THREE.Vector3(item.spherePos[0], item.spherePos[1], item.spherePos[2]);
      const gridPos = new THREE.Vector3(item.gridPos[0], item.gridPos[1], item.gridPos[2]);

      // Outward-facing spherical orientation
      _vecA.copy(spherePos).multiplyScalar(2);
      _lookMat.lookAt(_vecA, spherePos, THREE.Object3D.DEFAULT_UP);
      const sphereQuat = new THREE.Quaternion().setFromRotationMatrix(_lookMat);

      mesh.position.copy(spherePos);
      mesh.quaternion.copy(sphereQuat);
      mesh.renderOrder = 2;
      tilesGroup.add(mesh);

      tileEntries.push({
        mesh,
        mat,
        spherePos,
        gridPos,
        sphereQuat,
        staggerDelay: item.staggerDelay,
      });
    }

    // ------------------------------------------------------------------
    // 3. INTERACTIVE TWINKLING SPARKLES (custom ShaderMaterial + vortex physics)
    // ------------------------------------------------------------------
    const sparkleCount = isSoftwareGl ? 160 : 240;
    const sparkleGeo = new THREE.BufferGeometry();
    const sparklePositions = new Float32Array(sparkleCount * 3);
    const sparkleColors = new Float32Array(sparkleCount * 3);
    const sparkleSizes = new Float32Array(sparkleCount);
    const sparklePhases = new Float32Array(sparkleCount);
    const sparkleKinds = new Float32Array(sparkleCount);
    const sparkleParticles: SparkleParticleState[] = [];

    for (let i = 0; i < sparkleCount; i += 1) {
      // Deterministic golden-ratio sphere fill so sparkles illuminate every angle smoothly
      const u = (i + 0.5) / sparkleCount;
      const r = 0.42 + Math.cbrt((i * 0.6180339887) % 1) * 1.7;
      const theta = i * 2.399963229728653;
      const y = (u * 2 - 1) * 1.84;
      const safeR = Math.min(r, Math.sqrt(Math.max(0.08, 2.08 * 2.08 - y * y)));
      const x = Math.cos(theta) * safeR;
      const z = Math.sin(theta) * safeR;

      sparklePositions[i * 3] = x;
      sparklePositions[i * 3 + 1] = y;
      sparklePositions[i * 3 + 2] = z;

      // Luxury crystal palette: champagne gold, diamond white, and ice blue
      const tone = i % 5;
      if (tone === 0 || tone === 1) {
        sparkleColors[i * 3] = 0.97;
        sparkleColors[i * 3 + 1] = 0.87;
        sparkleColors[i * 3 + 2] = 0.64;
      } else if (tone === 2) {
        sparkleColors[i * 3] = 1.0;
        sparkleColors[i * 3 + 1] = 0.98;
        sparkleColors[i * 3 + 2] = 0.92;
      } else if (tone === 3) {
        sparkleColors[i * 3] = 0.72;
        sparkleColors[i * 3 + 1] = 0.89;
        sparkleColors[i * 3 + 2] = 1.0;
      } else {
        sparkleColors[i * 3] = 0.92;
        sparkleColors[i * 3 + 1] = 0.78;
        sparkleColors[i * 3 + 2] = 0.52;
      }

      const isDiamondStar = i % 4 === 0;
      sparkleSizes[i] = isDiamondStar ? 16.0 + (i % 5) * 3.4 : 7.5 + (i % 4) * 2.2;
      sparklePhases[i] = i * 0.73;
      sparkleKinds[i] = isDiamondStar ? 1.0 : 0.0;

      sparkleParticles.push({
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        homeRadius: safeR,
        homeTheta: theta,
        homeY: y,
        angularSpeed: 0.075 + (i % 7) * 0.022,
        bobPhase: i * 0.73,
        bobAmp: 0.04 + (i % 5) * 0.015,
      });
    }

    sparkleGeo.setAttribute('position', new THREE.BufferAttribute(sparklePositions, 3));
    sparkleGeo.setAttribute('aColor', new THREE.BufferAttribute(sparkleColors, 3));
    sparkleGeo.setAttribute('aSize', new THREE.BufferAttribute(sparkleSizes, 1));
    sparkleGeo.setAttribute('aPhase', new THREE.BufferAttribute(sparklePhases, 1));
    sparkleGeo.setAttribute('aKind', new THREE.BufferAttribute(sparkleKinds, 1));

    const sparkleMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: renderer.getPixelRatio() },
        uOpacity: { value: 0.92 },
        uSwirlBoost: { value: 0 },
        uBurstPulse: { value: 0 },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aPhase;
        attribute float aKind;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uSwirlBoost;
        uniform float uBurstPulse;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vKind;

        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float twinkleSpeed = 2.0 + uSwirlBoost * 4.2 + aKind * 1.1;
          float twinkle = 0.55 + 0.45 * sin(uTime * twinkleSpeed + aPhase * 3.17);
          float flash = pow(max(0.0, sin(uTime * 1.4 + aPhase * 5.13)), 8.0) * (0.45 + uSwirlBoost * 0.75);
          float energyScale = 1.0 + uSwirlBoost * 0.48 + uBurstPulse * 0.65 + flash * 0.35;

          vColor = mix(aColor, vec3(1.0, 0.99, 0.95), clamp(flash + uBurstPulse * 0.45, 0.0, 0.8));
          vAlpha = clamp(twinkle * 0.78 + flash * 0.45 + uSwirlBoost * 0.25 + uBurstPulse * 0.35, 0.15, 1.0);
          vKind = aKind;

          float dist = max(-mvPosition.z, 1.2);
          gl_PointSize = clamp(aSize * energyScale * uPixelRatio * (7.2 / dist), 1.5, 42.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vKind;

        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5) discard;

          // Soft circular luminous glow core
          float core = exp(-d * d * 24.0);
          float halo = smoothstep(0.5, 0.0, d) * 0.42;

          // Crisp 4-point diamond star flare for hero sparkles
          float ax = abs(uv.x);
          float ay = abs(uv.y);
          float cross = (exp(-ay * 34.0) * exp(-ax * 5.2) + exp(-ax * 34.0) * exp(-ay * 5.2)) * 0.78;
          float shape = mix(core + halo, core + halo * 0.75 + cross, vKind);

          float alpha = shape * vAlpha * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(vColor * (1.05 + core * 0.45), alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const sparkles = new THREE.Points(sparkleGeo, sparkleMat);
    sparkles.renderOrder = 3;
    globeAssembly.add(sparkles);
    geometries.push(sparkleGeo);
    materials.push(sparkleMat);

    // ------------------------------------------------------------------
    // 3B. INTERACTIVE CURSOR / TOUCH SPARKLE TRAIL POOL (ring buffer)
    // ------------------------------------------------------------------
    const trailCapacity = isSoftwareGl ? 48 : 64;
    const trailPool = createTrailSparklePool(trailCapacity);
    const trailGeo = new THREE.BufferGeometry();
    const trailPositions = new Float32Array(trailCapacity * 3);
    const trailColors = new Float32Array(trailCapacity * 3);
    const trailSizes = new Float32Array(trailCapacity);
    const trailAlphas = new Float32Array(trailCapacity);

    for (let i = 0; i < trailCapacity; i += 1) {
      const tint = i % 3;
      if (tint === 0) {
        trailColors[i * 3] = 1.0;
        trailColors[i * 3 + 1] = 0.92;
        trailColors[i * 3 + 2] = 0.7;
      } else if (tint === 1) {
        trailColors[i * 3] = 1.0;
        trailColors[i * 3 + 1] = 0.99;
        trailColors[i * 3 + 2] = 0.96;
      } else {
        trailColors[i * 3] = 0.74;
        trailColors[i * 3 + 1] = 0.91;
        trailColors[i * 3 + 2] = 1.0;
      }
      trailSizes[i] = 10;
      trailAlphas[i] = 0;
    }

    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    trailGeo.setAttribute('aColor', new THREE.BufferAttribute(trailColors, 3));
    trailGeo.setAttribute('aSize', new THREE.BufferAttribute(trailSizes, 1));
    trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(trailAlphas, 1));

    const trailMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: renderer.getPixelRatio() },
        uOpacity: { value: 1.0 },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vColor = aColor;
          vAlpha = aAlpha;
          float dist = max(-mvPosition.z, 1.2);
          gl_PointSize = clamp(aSize * uPixelRatio * (7.2 / dist), 0.0, 44.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5) discard;

          float core = exp(-d * d * 28.0);
          float ax = abs(uv.x);
          float ay = abs(uv.y);
          float star = (exp(-ay * 32.0) * exp(-ax * 4.8) + exp(-ax * 32.0) * exp(-ay * 4.8)) * 0.9;
          float alpha = (core + star) * vAlpha * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(vColor * 1.2, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const trailSparkles = new THREE.Points(trailGeo, trailMat);
    trailSparkles.frustumCulled = false;
    trailSparkles.renderOrder = 3;
    globeAssembly.add(trailSparkles);
    geometries.push(trailGeo);
    materials.push(trailMat);

    // ------------------------------------------------------------------
    // 3C. AMBIENT OUTER BOKEH HALO DUST (soft depth around glass dome)
    // ------------------------------------------------------------------
    const haloCount = isSoftwareGl ? 24 : 40;
    const haloGeo = new THREE.BufferGeometry();
    const haloPositions = new Float32Array(haloCount * 3);
    const haloSizes = new Float32Array(haloCount);
    const haloPhases = new Float32Array(haloCount);
    for (let i = 0; i < haloCount; i += 1) {
      const a = i * 2.399963229728653;
      const rad = 2.62 + ((i * 0.37) % 1) * 1.35;
      const y = (((i + 0.5) / haloCount) * 2 - 1) * 2.35;
      haloPositions[i * 3] = Math.cos(a) * rad;
      haloPositions[i * 3 + 1] = y;
      haloPositions[i * 3 + 2] = Math.sin(a) * rad * 0.65 - 0.6;
      haloSizes[i] = 16 + (i % 4) * 5;
      haloPhases[i] = i * 1.19;
    }
    haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPositions, 3));
    haloGeo.setAttribute('aSize', new THREE.BufferAttribute(haloSizes, 1));
    haloGeo.setAttribute('aPhase', new THREE.BufferAttribute(haloPhases, 1));

    const haloMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: renderer.getPixelRatio() },
        uOpacity: { value: 0.42 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;

        void main() {
          vec3 pos = position;
          pos.y += sin(uTime * 0.45 + aPhase) * 0.14;
          pos.x += cos(uTime * 0.32 + aPhase * 1.3) * 0.08;
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          vAlpha = 0.25 + 0.35 * sin(uTime * 0.9 + aPhase * 2.7);
          float dist = max(-mvPosition.z, 1.6);
          gl_PointSize = clamp(aSize * uPixelRatio * (8.5 / dist), 3.0, 48.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vAlpha;

        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5) discard;
          float glow = pow(1.0 - d * 2.0, 2.6);
          vec3 col = mix(vec3(0.72, 0.85, 1.0), vec3(0.95, 0.84, 0.62), 0.55);
          gl_FragColor = vec4(col, glow * vAlpha * uOpacity);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloDust = new THREE.Points(haloGeo, haloMat);
    haloDust.renderOrder = 1;
    globeAssembly.add(haloDust);
    geometries.push(haloGeo);
    materials.push(haloMat);

    // ------------------------------------------------------------------
    // 4. OPTICAL CRYSTAL DOME SHELL + FRESNEL RIM + MERIDIAN ACCENT ARC
    // ------------------------------------------------------------------
    const domeGeo = new THREE.SphereGeometry(2.26, 48, 36);
    const domeMat = new THREE.MeshPhysicalMaterial({
      color: 0xeef6ff,
      metalness: 0.04,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.52,
      reflectivity: 1.0,
      envMapIntensity: 1.65,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const domeMesh = new THREE.Mesh(domeGeo, domeMat);
    domeMesh.renderOrder = 4;
    globeAssembly.add(domeMesh);
    geometries.push(domeGeo);
    materials.push(domeMat);

    // Custom Fresnel glass edge sheen so the crystal sphere silhouette reads sharply
    const fresnelGeo = new THREE.SphereGeometry(2.29, 44, 32);
    const fresnelMat = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 1.0 },
        uColorA: { value: new THREE.Color(0xe8d5ac) },
        uColorB: { value: new THREE.Color(0x93c5fd) },
      },
      vertexShader: `
        varying vec3 vNormalDir;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalDir = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec3 vNormalDir;
        varying vec3 vViewDir;
        void main() {
          float ndotv = clamp(dot(normalize(vNormalDir), normalize(vViewDir)), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 3.2);
          float sheen = smoothstep(0.45, 0.92, rim);
          vec3 col = mix(uColorB, uColorA, clamp(vNormalDir.y * 0.5 + 0.5, 0.0, 1.0));
          gl_FragColor = vec4(col, sheen * 0.48 * uOpacity);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fresnelMesh = new THREE.Mesh(fresnelGeo, fresnelMat);
    fresnelMesh.renderOrder = 5;
    globeAssembly.add(fresnelMesh);
    geometries.push(fresnelGeo);
    materials.push(fresnelMat);

    // Delicate tilted brushed-gold meridian accent ring
    const meridianGeo = new THREE.TorusGeometry(2.44, 0.011, 12, 88);
    const meridianMat = new THREE.MeshStandardMaterial({
      color: 0xd8b97a,
      metalness: 0.92,
      roughness: 0.24,
      transparent: true,
      opacity: 0.48,
    });
    const meridianMesh = new THREE.Mesh(meridianGeo, meridianMat);
    meridianMesh.rotation.set(Math.PI * 0.42, Math.PI * 0.14, 0);
    globeAssembly.add(meridianMesh);
    geometries.push(meridianGeo);
    materials.push(meridianMat);

    // Responsive sizing & camera framing across mobile (360px+) and desktop (1440px+)
    let currentRestZ = CAMERA_REST_Z;
    let currentScale = 1.0;

    const applyResponsiveLayout = (w: number, h: number) => {
      const aspect = w / Math.max(h, 1);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);

      if (w < 640) {
        currentRestZ = 13.2;
        currentScale = 0.78;
        globeAssembly.position.y = 0.48;
      } else if (w < 1024) {
        currentRestZ = 9.8;
        currentScale = 0.88;
        globeAssembly.position.y = 0.56;
      } else {
        currentRestZ = CAMERA_REST_Z;
        currentScale = 0.92;
        globeAssembly.position.y = GLOBE_CENTER_Y;
      }
      globeAssembly.scale.setScalar(currentScale);
      const dpr = renderer.getPixelRatio();
      sparkleMat.uniforms.uPixelRatio.value = dpr;
      trailMat.uniforms.uPixelRatio.value = dpr;
      haloMat.uniforms.uPixelRatio.value = dpr;
    };
    applyResponsiveLayout(initialW, initialH);

    // Pre-compile shaders on hardware GPUs (skipped on software WebGL per threejs skill)
    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Non-fatal shader pre-warm guard
      }
    }

    // ------------------------------------------------------------------
    // 5. SMOOTH ORBIT CONTROLS, PINCH/WHEEL ZOOM, KEYBOARD & TRAIL FIELD
    // ------------------------------------------------------------------
    let orbitState: GlobeOrbitState = createInitialGlobeOrbitState();
    const activePointers = new Map<number, { x: number; y: number }>();
    let activePointerId: number | null = null;
    let lastPinchDist: number | null = null;
    let hadMultiTouch = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let lastPointerTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let lastSwirlAttr = '';
    let lastDragAttr = '';
    let lastZoomAttr = '';
    let lastTrailAttr = '';
    let lastActiveTrailCount = 0;
    let lastTrailSpawnMs = 0;

    // Interactive cursor/touch vortex tracking inside the crystal globe local space
    const pointerField = {
      active: false,
      hasNdc: false,
      ndcX: 0,
      ndcY: 0,
      localX: 0,
      localY: 0,
      localZ: 0.8,
      prevLocalX: 0,
      prevLocalY: 0,
      vx: 0,
      vy: 0,
      lastMoveMs: 0,
    };

    const getTwoPointerDistance = (): number | null => {
      if (activePointers.size < 2) return null;
      const pts = Array.from(activePointers.values());
      return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    };

    const updatePointerNdcFromEvent = (e: PointerEvent) => {
      const bounds = container.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;
      pointerField.ndcX = ((e.clientX - bounds.left) / bounds.width) * 2 - 1;
      pointerField.ndcY = -((e.clientY - bounds.top) / bounds.height) * 2 + 1;
      pointerField.hasNdc = true;
      pointerField.lastMoveMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    };

    const syncOrbitDomAttributes = (activeTrailCount: number = lastActiveTrailCount) => {
      lastActiveTrailCount = activeTrailCount;
      const dragAttr = orbitState.isDragging ? 'true' : 'false';
      if (dragAttr !== lastDragAttr) {
        lastDragAttr = dragAttr;
        container.setAttribute('data-orbit-dragging', dragAttr);
      }
      const roundedSwirl = orbitState.swirlEnergy.toFixed(2);
      if (roundedSwirl !== lastSwirlAttr) {
        lastSwirlAttr = roundedSwirl;
        container.setAttribute('data-swirl-energy', roundedSwirl);
      }
      const roundedZoom = orbitState.zoomOffset.toFixed(2);
      if (roundedZoom !== lastZoomAttr) {
        lastZoomAttr = roundedZoom;
        container.setAttribute('data-zoom-offset', roundedZoom);
      }
      const trailAttr = String(activeTrailCount);
      if (trailAttr !== lastTrailAttr) {
        lastTrailAttr = trailAttr;
        container.setAttribute('data-active-trails', trailAttr);
      }
    };

    const updateCursorStyle = () => {
      if (phaseRef.current !== 'globe') {
        container.style.cursor = '';
      } else {
        container.style.cursor = orbitState.isDragging ? 'grabbing' : 'grab';
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (phaseRef.current !== 'globe') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      updatePointerNdcFromEvent(e);

      if (activePointers.size === 2) {
        hadMultiTouch = true;
        lastPinchDist = getTwoPointerDistance();
        orbitState.isDragging = false;
        activePointerId = null;
        updateCursorStyle();
        syncOrbitDomAttributes();
        return;
      }

      if (activePointers.size === 1) {
        hadMultiTouch = false;
        activePointerId = e.pointerId;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        lastPointerTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
        orbitState = beginOrbitDrag(orbitState);
        updateCursorStyle();
        syncOrbitDomAttributes();
      }

      try {
        container.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable in synthetic test environments
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (phaseRef.current !== 'globe') return;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      updatePointerNdcFromEvent(e);

      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // Two-finger mobile pinch-to-zoom
      if (activePointers.size >= 2) {
        const nextDist = getTwoPointerDistance();
        if (lastPinchDist !== null && nextDist !== null) {
          orbitState = applyOrbitPinchZoomDelta(orbitState, lastPinchDist, nextDist);
          syncOrbitDomAttributes();
        }
        lastPinchDist = nextDist;
        return;
      }

      if (orbitState.isDragging && e.pointerId === activePointerId) {
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        const dt = Math.min(Math.max((now - lastPointerTime) / 1000, 0.004), 0.1);
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        lastPointerTime = now;

        const bounds = container.getBoundingClientRect();
        orbitState = applyOrbitDragDelta(orbitState, dx, dy, bounds.width, bounds.height, dt);

        // Immediately emit luminous stardust trail sparkles along drag strokes (works smoothly at any framerate)
        if (Math.hypot(dx, dy) > 2.5 && now - lastTrailSpawnMs > 18) {
          lastTrailSpawnMs = now;
          projectPointerIntoGlobeLocal(dt, now);
          if (pointerField.active) {
            const jitter = ((now * 0.037) % 1) - 0.5;
            spawnTrailSparkle(trailPool, {
              x: pointerField.localX + jitter * 0.14,
              y: pointerField.localY + Math.cos(now * 0.02) * 0.09,
              z: 0.78 + jitter * 0.42,
              vx: pointerField.vx * 0.25 + jitter * 0.75,
              vy: pointerField.vy * 0.25 + 0.24,
              vz: jitter * 0.35,
              size: 20 + Math.abs(jitter) * 8,
              life: 1.05,
            });
          }
        }
        syncOrbitDomAttributes();
      } else if (e.pointerType === 'mouse') {
        // Gentle ambient sparkle stir when hovering swiftly over the crystal dome
        const speedPx = Math.hypot(e.movementX || 0, e.movementY || 0);
        if (speedPx > 12) {
          orbitState.swirlEnergy = Math.min(1, orbitState.swirlEnergy + 0.05);
          if (now - lastTrailSpawnMs > 36) {
            lastTrailSpawnMs = now;
            projectPointerIntoGlobeLocal(0.016, now);
            if (pointerField.active) {
              const jitter = ((now * 0.043) % 1) - 0.5;
              spawnTrailSparkle(trailPool, {
                x: pointerField.localX + jitter * 0.12,
                y: pointerField.localY + Math.sin(now * 0.02) * 0.08,
                z: 0.72 + jitter * 0.35,
                vx: pointerField.vx * 0.22 + jitter * 0.45,
                vy: pointerField.vy * 0.22 + 0.18,
                vz: jitter * 0.25,
                size: 15,
                life: 0.78,
              });
            }
          }
        }
      }
    };

    const finishPointerDrag = (e: PointerEvent, allowClick: boolean) => {
      activePointers.delete(e.pointerId);

      try {
        if (container.hasPointerCapture(e.pointerId)) {
          container.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Safe cleanup
      }

      // Transition smoothly from pinch back to idle/remaining finger without snap or accidental tap
      if (activePointers.size >= 1) {
        lastPinchDist = getTwoPointerDistance();
        const remaining = activePointers.entries().next().value as
          | [number, { x: number; y: number }]
          | undefined;
        if (remaining) {
          activePointerId = remaining[0];
          lastPointerX = remaining[1].x;
          lastPointerY = remaining[1].y;
          lastPointerTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
        }
        return;
      }

      lastPinchDist = null;
      const wasClick =
        allowClick &&
        !hadMultiTouch &&
        orbitState.isDragging &&
        e.pointerId === activePointerId &&
        isOrbitClickRelease(orbitState.dragDistancePx);

      activePointerId = null;
      hadMultiTouch = false;
      orbitState = endOrbitDrag(orbitState);
      updateCursorStyle();
      syncOrbitDomAttributes();

      if (wasClick && phaseRef.current === 'globe') {
        orbitState = triggerSparkleBurst(orbitState, 1.0);
        onGlobeClickRef.current();
      }
    };

    const handlePointerUp = (e: PointerEvent) => finishPointerDrag(e, true);
    const handlePointerCancel = (e: PointerEvent) => finishPointerDrag(e, false);
    const handlePointerLeave = () => {
      if (!orbitState.isDragging && activePointers.size === 0) {
        pointerField.hasNdc = false;
        pointerField.active = false;
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (phaseRef.current !== 'globe') return;
      e.preventDefault();
      orbitState = applyOrbitZoomDelta(orbitState, e.deltaY);
      syncOrbitDomAttributes();
    };

    onKeyboardOrbitRef.current = (action: OrbitKeyboardAction) => {
      if (phaseRef.current !== 'globe') return;
      orbitState = applyOrbitKeyboardStep(orbitState, action);
      syncOrbitDomAttributes();
      kickLoopRef.current?.();
    };

    onEnterDiveRef.current = () => {
      orbitState = triggerSparkleBurst(orbitState, 1.0);
      transitionRef.current.diveStartYaw = normalizeAngleShort(orbitState.yaw);
      transitionRef.current.diveStartPitch = orbitState.pitch;
      transitionRef.current.diveStartZoom = orbitState.zoomOffset;
      orbitState.isDragging = false;
      activePointerId = null;
      activePointers.clear();
      lastPinchDist = null;
      updateCursorStyle();
      syncOrbitDomAttributes();
    };

    container.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    container.addEventListener('pointerleave', handlePointerLeave);
    container.addEventListener('wheel', handleWheel, { passive: false });

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) onContextLostRef.current();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry || disposed) return;
            applyResponsiveLayout(
              Math.max(entry.contentRect.width, 320),
              Math.max(entry.contentRect.height, 320)
            );
          })
        : null;
    resizeObserver?.observe(container);
    syncOrbitDomAttributes();
    updateCursorStyle();

    // Software WebGL GPU-sync pacing helper (prevents starving main thread in headless SwiftShader)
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
        // WebGL1 fallback
      }
      pollTimerId = window.setTimeout(cb, 80);
    }

    function projectPointerIntoGlobeLocal(dt: number, nowMs: number) {
      const stale = nowMs - pointerField.lastMoveMs > 320 && !orbitState.isDragging;
      if (!pointerField.hasNdc || stale || phaseRef.current !== 'globe') {
        pointerField.active = false;
        pointerField.vx *= Math.exp(-6 * dt);
        pointerField.vy *= Math.exp(-6 * dt);
        return;
      }

      // Intersect cursor ray with a front-facing plane bisecting the crystal globe
      _globeCenterWorld.set(
        globeAssembly.position.x,
        globeAssembly.position.y,
        globeAssembly.position.z
      );
      camera.getWorldDirection(_camForward);
      _hitPlane.setFromNormalAndCoplanarPoint(_camForward, _globeCenterWorld);

      _pointerNdc.set(pointerField.ndcX, pointerField.ndcY);
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hit = _raycaster.ray.intersectPlane(_hitPlane, _vecC);
      if (!hit) {
        pointerField.active = false;
        return;
      }

      globeAssembly.updateMatrixWorld();
      _invAssemblyMat.copy(globeAssembly.matrixWorld).invert();
      _vecC.applyMatrix4(_invAssemblyMat);

      if (pointerField.active) {
        pointerField.vx = THREE.MathUtils.clamp(
          (_vecC.x - pointerField.prevLocalX) / Math.max(dt, 0.008),
          -8,
          8
        );
        pointerField.vy = THREE.MathUtils.clamp(
          (_vecC.y - pointerField.prevLocalY) / Math.max(dt, 0.008),
          -8,
          8
        );
      } else {
        pointerField.vx = 0;
        pointerField.vy = 0;
      }

      pointerField.prevLocalX = _vecC.x;
      pointerField.prevLocalY = _vecC.y;
      pointerField.localX = _vecC.x;
      pointerField.localY = _vecC.y;
      pointerField.localZ = _vecC.z;
      pointerField.active = Math.hypot(_vecC.x, _vecC.y) < 3.4;
    }

    function applyUnrollProgress(unrollRaw: number, elapsedSec: number, dt: number, nowMs: number) {
      const easedGlobal = easeInOutCubic(unrollRaw);
      const tState = transitionRef.current;

      // Camera dive + FOV expansion + subtle orbital breathing parallax
      const restZWithZoom =
        currentRestZ +
        (unrollRaw === 0
          ? orbitState.zoomOffset
          : THREE.MathUtils.lerp(tState.diveStartZoom, 0, easedGlobal));
      const targetZ = THREE.MathUtils.lerp(restZWithZoom, CAMERA_DIVE_Z, easedGlobal);
      const nextFov = THREE.MathUtils.lerp(CAMERA_REST_FOV, CAMERA_DIVE_FOV, easedGlobal);
      const camParallaxX =
        unrollRaw === 0
          ? Math.sin(orbitState.yaw * 0.65) * 0.28
          : THREE.MathUtils.lerp(Math.sin(tState.diveStartYaw * 0.65) * 0.28, 0, easedGlobal);
      const camParallaxY =
        unrollRaw === 0
          ? 0.18 + orbitState.pitch * 0.24
          : THREE.MathUtils.lerp(0.18 + tState.diveStartPitch * 0.24, 0.08, easedGlobal);
      camera.position.set(camParallaxX, camParallaxY, targetZ);
      camera.lookAt(0, THREE.MathUtils.lerp(-0.18, 0, easedGlobal), 0);
      if (Math.abs(camera.fov - nextFov) > 0.01) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }

      // Smoothly blend orbited angles back to dead-center during dive so the flat grid aligns cleanly
      if (unrollRaw === 0) {
        globeAssembly.rotation.x = orbitState.pitch * 0.42;
        globeAssembly.rotation.y = orbitState.yaw * 0.22;
        tilesGroup.rotation.y = orbitState.yaw * 0.78;
        tilesGroup.rotation.x = orbitState.pitch * 0.58;
      } else {
        globeAssembly.rotation.x = THREE.MathUtils.lerp(tState.diveStartPitch * 0.42, 0, easedGlobal);
        globeAssembly.rotation.y = THREE.MathUtils.lerp(tState.diveStartYaw * 0.22, 0, easedGlobal);
        tilesGroup.rotation.y = THREE.MathUtils.lerp(tState.diveStartYaw * 0.78, 0, easedGlobal);
        tilesGroup.rotation.x = THREE.MathUtils.lerp(tState.diveStartPitch * 0.58, 0, easedGlobal);
      }

      // Pedestal & crystal dome open/dissolve cleanly during the dive
      const shellFade = Math.max(0, 1 - easedGlobal * 1.35);
      baseMat.opacity = shellFade;
      goldMat.opacity = shellFade;
      plinthDiskMat.opacity = shellFade;
      pinMat.opacity = shellFade;
      domeMat.opacity = 0.14 * shellFade;
      fresnelMat.uniforms.uOpacity.value = shellFade;
      meridianMat.opacity = 0.48 * shellFade;

      const shellScale = 1 + easedGlobal * 0.42;
      domeMesh.scale.setScalar(shellScale);
      fresnelMesh.scale.setScalar(shellScale);
      pedestalGroup.position.y = -2.02 - easedGlobal * 1.45;
      pedestalGroup.visible = shellFade > 0.01;
      domeMesh.visible = shellFade > 0.01;
      fresnelMesh.visible = shellFade > 0.01;
      meridianMesh.visible = shellFade > 0.01;

      // Inner champagne glow pulses warmly as the user spins or shakes the globe
      champagneGlow.intensity = 1.9 + orbitState.swirlEnergy * 1.35 + orbitState.burstPulse * 1.85;

      // Interactive twinkling sparkles inside the crystal dome
      projectPointerIntoGlobeLocal(dt, nowMs);
      const sparkleAttr = sparkleGeo.attributes.position as THREE.BufferAttribute;
      const spread = 1 + easedGlobal * 1.35;

      for (let i = 0; i < sparkleParticles.length; i += 1) {
        const p = sparkleParticles[i];
        if (unrollRaw === 0) {
          stepSparkleParticle(p, {
            dt,
            elapsedSec,
            swirlEnergy: orbitState.swirlEnergy,
            burstPulse: orbitState.burstPulse,
            domeInnerRadius: SPARKLE_DOME_INNER_RADIUS,
            pointer: {
              active: pointerField.active,
              x: pointerField.localX,
              y: pointerField.localY,
              z: pointerField.localZ,
              vx: pointerField.vx,
              vy: pointerField.vy,
              radius: orbitState.isDragging ? 1.35 : 1.08,
              strength: orbitState.isDragging ? 1.45 : 1.0,
            },
          });
          sparkleAttr.setXYZ(i, p.x, p.y, p.z);
        } else {
          // Swirl and disperse outward dramatically during dive unroll
          const angle = p.homeTheta + elapsedSec * p.angularSpeed * (1 + easedGlobal * 4.5);
          sparkleAttr.setXYZ(
            i,
            Math.cos(angle) * p.homeRadius * spread,
            p.homeY * (1 + easedGlobal * 0.45) + Math.sin(elapsedSec * 1.8 + p.bobPhase) * p.bobAmp * 1.4,
            Math.sin(angle) * p.homeRadius * spread
          );
        }
      }
      sparkleAttr.needsUpdate = true;

      // Spawn luminous cursor/touch sparkle trail flares inside the crystal dome
      if (
        unrollRaw === 0 &&
        pointerField.active &&
        Math.hypot(pointerField.vx, pointerField.vy) > 0.25 &&
        nowMs - lastTrailSpawnMs > (orbitState.isDragging ? 24 : 42)
      ) {
        lastTrailSpawnMs = nowMs;
        const spawnCount = orbitState.isDragging ? 2 : 1;
        for (let s = 0; s < spawnCount; s += 1) {
          const jitter = ((elapsedSec * 37.3 + s * 11.7) % 1) - 0.5;
          spawnTrailSparkle(trailPool, {
            x: pointerField.localX + jitter * 0.16,
            y: pointerField.localY + Math.cos(elapsedSec * 17 + s) * 0.1,
            z: 0.72 + jitter * 0.45,
            vx: pointerField.vx * 0.28 + jitter * 0.65,
            vy: pointerField.vy * 0.28 + 0.18,
            vz: jitter * 0.35,
            size: orbitState.isDragging ? 19 + (s % 2) * 5 : 14,
            life: orbitState.isDragging ? 0.92 : 0.72,
          });
        }
      }

      const activeTrailCount = stepTrailSparklePool(trailPool, dt, SPARKLE_DOME_INNER_RADIUS);
      const trailPosAttr = trailGeo.attributes.position as THREE.BufferAttribute;
      const trailSizeAttr = trailGeo.attributes.aSize as THREE.BufferAttribute;
      const trailAlphaAttr = trailGeo.attributes.aAlpha as THREE.BufferAttribute;
      for (let i = 0; i < trailPool.items.length; i += 1) {
        const item = trailPool.items[i];
        if (!item.active) {
          trailAlphaAttr.setX(i, 0);
          trailSizeAttr.setX(i, 0);
        } else {
          const lifeRatio = 1 - item.age / item.life;
          trailPosAttr.setXYZ(i, item.x, item.y, item.z);
          trailSizeAttr.setX(i, item.size * (0.65 + lifeRatio * 0.55));
          trailAlphaAttr.setX(i, lifeRatio * lifeRatio);
        }
      }
      trailPosAttr.needsUpdate = true;
      trailSizeAttr.needsUpdate = true;
      trailAlphaAttr.needsUpdate = true;

      trailMat.uniforms.uOpacity.value = Math.max(0, 1 - easedGlobal * 1.15);
      haloMat.uniforms.uTime.value = elapsedSec;
      haloMat.uniforms.uOpacity.value = 0.42 * shellFade;

      sparkleMat.uniforms.uTime.value = elapsedSec;
      sparkleMat.uniforms.uSwirlBoost.value = orbitState.swirlEnergy;
      sparkleMat.uniforms.uBurstPulse.value = orbitState.burstPulse;
      sparkleMat.uniforms.uOpacity.value = 0.94 * Math.max(0, 1 - easedGlobal * 0.85);
      syncOrbitDomAttributes(activeTrailCount);

      // Sphere-to-grid unroll per tile with staggered arrival
      for (let i = 0; i < tileEntries.length; i += 1) {
        const entry = tileEntries[i];
        const span = Math.max(0.25, 1 - entry.staggerDelay);
        const localT = Math.min(Math.max((unrollRaw - entry.staggerDelay) / span, 0), 1);
        const easedLocal = easeInOutCubic(localT);

        // Arc slightly outward in Z mid-flight so tiles feel lush and dimensional
        const arcBoost = Math.sin(easedLocal * Math.PI) * 0.42;
        _vecB.lerpVectors(entry.spherePos, entry.gridPos, easedLocal);
        _vecB.z += arcBoost;
        entry.mesh.position.copy(_vecB);

        _targetQuat.copy(entry.sphereQuat).slerp(_identityQuat, easedLocal);
        entry.mesh.quaternion.copy(_targetQuat);

        // Slightly scale tiles up into editorial grid framing and fade cleanly as DOM grid takes over
        const tileScale = THREE.MathUtils.lerp(1.0, 1.08, easedLocal);
        entry.mesh.scale.setScalar(tileScale);
        entry.mat.opacity = 0.96 * Math.max(0, 1 - Math.max(0, (easedGlobal - 0.72) / 0.28));
      }

      // Gently tilt meridian ring with subtle extra shimmer when spun briskly
      meridianMesh.rotation.z = elapsedSec * 0.08 + orbitState.yaw * 0.25;
    }

    let lastTimestamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let elapsedTotal = 0;
    let isLoopRunning = false;

    function scheduleNext() {
      if (disposed) {
        isLoopRunning = false;
        return;
      }
      isLoopRunning = true;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    }

    function tick() {
      if (disposed) {
        isLoopRunning = false;
        return;
      }

      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const delta = Math.min(Math.max((now - lastTimestamp) / 1000, 0.001), 0.1);
      lastTimestamp = now;
      elapsedTotal += delta;

      const tState = transitionRef.current;
      const isIdle = tState.mode === 'idle';
      orbitState = stepGlobeOrbit(orbitState, delta, isIdle);

      if (tState.mode === 'diving') {
        const raw = Math.min(1, (now - tState.startMs) / SURPRISE_DIVE_DURATION_MS);
        applyUnrollProgress(raw, elapsedTotal, delta, now);
        if (Math.abs(raw - tState.lastProgressReported) >= 0.03 || raw === 1) {
          tState.lastProgressReported = raw;
          onDiveProgressRef.current?.(raw);
        }
        if (raw >= 1) {
          tState.mode = 'revealed';
          onDiveCompleteRef.current();
        }
      } else if (tState.mode === 'resetting') {
        const raw = Math.min(1, (now - tState.startMs) / SURPRISE_RESET_DURATION_MS);
        const reverseUnroll = 1 - raw;
        applyUnrollProgress(reverseUnroll, elapsedTotal, delta, now);
        if (Math.abs(reverseUnroll - tState.lastProgressReported) >= 0.03 || raw === 1) {
          tState.lastProgressReported = reverseUnroll;
          onDiveProgressRef.current?.(reverseUnroll);
        }
        if (raw >= 1) {
          tState.mode = 'idle';
          orbitState = createInitialGlobeOrbitState();
          updateCursorStyle();
          onResetCompleteRef.current();
        }
      } else if (tState.mode === 'revealed') {
        applyUnrollProgress(1, elapsedTotal, delta, now);
      } else {
        applyUnrollProgress(0, elapsedTotal, delta, now);
      }

      renderer.render(scene, camera);

      // Pause GPU ticking once fully revealed behind the opaque editorial DOM grid (saves mobile battery)
      if (tState.mode !== 'revealed') {
        scheduleNext();
      } else {
        isLoopRunning = false;
      }
    }

    kickLoopRef.current = () => {
      if (disposed || isLoopRunning) return;
      lastTimestamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
      scheduleNext();
    };

    // Immediate first frame draw
    const initNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
    applyUnrollProgress(0, 0, 0.016, initNow);
    renderer.render(scene, camera);
    scheduleNext();

    return () => {
      disposed = true;
      isLoopRunning = false;
      kickLoopRef.current = null;
      onEnterDiveRef.current = null;
      onKeyboardOrbitRef.current = null;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(pollTimerId);
      container.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      container.removeEventListener('pointerleave', handlePointerLeave);
      container.removeEventListener('wheel', handleWheel);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      resizeObserver?.disconnect();

      // Cancel pending thumbnail downloads cleanly
      for (const img of pendingImages) {
        img.onload = null;
        img.onerror = null;
      }

      // Full GPU resource disposal (zero memory leaks)
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      renderer.dispose();
      mountEl.innerHTML = '';
    };
  }, []);

  const isInteractiveGlobe = phase === 'globe';

  return (
    <div
      ref={containerRef}
      data-testid="surprise-globe-stage"
      data-phase={phase}
      role={isInteractiveGlobe ? 'button' : undefined}
      tabIndex={isInteractiveGlobe ? 0 : -1}
      aria-label={isInteractiveGlobe ? ariaLabel : undefined}
      onKeyDown={(e) => {
        if (!isInteractiveGlobe) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onGlobeClick();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onKeyboardOrbitRef.current?.('left');
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          onKeyboardOrbitRef.current?.('right');
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          onKeyboardOrbitRef.current?.('up');
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          onKeyboardOrbitRef.current?.('down');
        } else if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          onKeyboardOrbitRef.current?.('zoomIn');
        } else if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          onKeyboardOrbitRef.current?.('zoomOut');
        } else if (e.key === '0') {
          e.preventDefault();
          onKeyboardOrbitRef.current?.('reset');
        }
      }}
      className={`relative w-full h-full select-none outline-none focus-visible:ring-2 focus-visible:ring-[#D8B97A]/70 ${
        isInteractiveGlobe ? 'cursor-grab touch-none' : 'pointer-events-none'
      }`}
    >
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        data-testid="surprise-globe-canvas-wrap"
        className="w-full h-full"
      />
    </div>
  );
};
