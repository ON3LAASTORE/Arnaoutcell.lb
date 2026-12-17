import * as THREE from 'three';
import type { HardwareModelKey } from '../../utils/studioShowcaseData';
import type { PhoneCameraStyle } from '../../utils/mobilePhoneShowcase';
import type { StudioMaterialLibrary } from './studioMaterials';
import { computeExplodedPosition } from '../../utils/studioShowcaseData';

export interface HardwareAssemblyHandle {
  group: THREE.Group;
  applyExplode: (amount: number) => void;
  dispose: () => void;
}

export interface HardwareAssemblyOptions {
  cameraStyle?: PhoneCameraStyle;
}

function registerExplodablePart(
  parts: THREE.Object3D[],
  object: THREE.Object3D,
  basePos: readonly [number, number, number],
  explodeOffset: readonly [number, number, number]
): THREE.Object3D {
  object.position.set(basePos[0], basePos[1], basePos[2]);
  object.userData.basePos = [...basePos];
  object.userData.explodeOffset = [...explodeOffset];
  parts.push(object);
  return object;
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(radius, width / 2, height / 2);

  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + r);
  shape.lineTo(x + width, y + height - r);
  shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  shape.lineTo(x + r, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

function buildAudioAncAssembly(
  mats: StudioMaterialLibrary,
  parts: THREE.Object3D[]
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'AudioAncAssembly';

  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.92, -0.05, 0),
    new THREE.Vector3(-0.84, 0.72, 0),
    new THREE.Vector3(0, 1.05, 0),
    new THREE.Vector3(0.84, 0.72, 0),
    new THREE.Vector3(0.92, -0.05, 0),
  ]);
  const headbandMesh = new THREE.Mesh(
    new THREE.TubeGeometry(archCurve, 44, 0.085, 16, false),
    mats.primaryBody
  );
  headbandMesh.castShadow = true;
  root.add(registerExplodablePart(parts, headbandMesh, [0, 0.1, 0], [0, 0.42, 0]));

  const innerPadCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, 0.8, 0),
    new THREE.Vector3(0, 0.985, 0),
    new THREE.Vector3(0.56, 0.8, 0),
  ]);
  const innerPadMesh = new THREE.Mesh(
    new THREE.TubeGeometry(innerPadCurve, 28, 0.068, 12, false),
    mats.matteGrip
  );
  root.add(registerExplodablePart(parts, innerPadMesh, [0, 0.08, 0], [0, 0.24, 0]));

  const cushionProfile = [
    new THREE.Vector2(0.24, -0.09),
    new THREE.Vector2(0.45, -0.1),
    new THREE.Vector2(0.51, -0.02),
    new THREE.Vector2(0.49, 0.11),
    new THREE.Vector2(0.32, 0.13),
    new THREE.Vector2(0.22, 0.04),
  ];
  const cushionGeo = new THREE.LatheGeometry(cushionProfile, 36);
  cushionGeo.rotateZ(Math.PI / 2);

  for (const side of [-1, 1] as const) {
    const dir = side;
    const xBase = dir * 0.92;

    const yokeArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.044, 0.48, 18),
      mats.machinedMetal
    );
    yokeArm.rotation.z = dir * -0.16;
    yokeArm.castShadow = true;
    root.add(registerExplodablePart(parts, yokeArm, [dir * 0.9, 0.16, 0], [dir * 0.2, 0.15, 0]));

    const outerCup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.44, 0.49, 0.22, 36),
      mats.primaryBody
    );
    outerCup.rotation.z = Math.PI / 2;
    outerCup.castShadow = true;
    root.add(registerExplodablePart(parts, outerCup, [xBase, -0.34, 0], [dir * 0.65, 0, 0]));

    const accentRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.018, 14, 48),
      mats.emissiveAccent
    );
    accentRing.rotation.y = Math.PI / 2;
    root.add(
      registerExplodablePart(parts, accentRing, [xBase + dir * 0.11, -0.34, 0], [dir * 0.82, 0, 0])
    );

    const driverPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.06, 32),
      mats.copperCore
    );
    driverPlate.rotation.z = Math.PI / 2;
    root.add(
      registerExplodablePart(parts, driverPlate, [xBase - dir * 0.04, -0.34, 0], [dir * 0.34, 0, 0])
    );

    const cushionMesh = new THREE.Mesh(cushionGeo, mats.matteGrip);
    cushionMesh.scale.x = dir;
    root.add(
      registerExplodablePart(
        parts,
        cushionMesh,
        [xBase - dir * 0.14, -0.34, 0],
        [dir * 0.12, 0, 0]
      )
    );
  }

  return root;
}

function addRearLensPair(
  root: THREE.Group,
  parts: THREE.Object3D[],
  mats: StudioMaterialLibrary,
  lx: number,
  ly: number,
  zBase: number,
  radius: number
): void {
  const bezel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius + 0.006, 0.055, 24),
    mats.machinedMetal
  );
  bezel.rotation.x = Math.PI / 2;
  root.add(registerExplodablePart(parts, bezel, [lx, ly, zBase], [-0.12, 0.1, -1.04]));

  const innerRing = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.82, radius * 0.82, 0.06, 24),
    mats.matteGrip
  );
  innerRing.rotation.x = Math.PI / 2;
  root.add(registerExplodablePart(parts, innerRing, [lx, ly, zBase - 0.008], [-0.12, 0.1, -1.08]));

  const lensGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.65, radius * 0.65, 0.02, 24),
    mats.opticalGlass
  );
  lensGlass.rotation.x = Math.PI / 2;
  lensGlass.renderOrder = 4;
  root.add(registerExplodablePart(parts, lensGlass, [lx, ly, zBase - 0.028], [-0.12, 0.1, -1.14]));
}

function addCameraIslandByStyle(
  root: THREE.Group,
  parts: THREE.Object3D[],
  mats: StudioMaterialLibrary,
  style: PhoneCameraStyle
): void {
  if (style === 'halo-ring') {
    // Circular Hasselblad / Cosmos Ring centered in upper rear third
    const haloBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.38, 0.065, 36),
      mats.secondaryTrim
    );
    haloBase.rotation.x = Math.PI / 2;
    root.add(registerExplodablePart(parts, haloBase, [0, 0.54, -0.115], [0, 0.12, -0.94]));

    const haloTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.35, 0.022, 14, 48),
      mats.machinedMetal
    );
    root.add(registerExplodablePart(parts, haloTrim, [0, 0.54, -0.145], [0, 0.12, -0.98]));

    addRearLensPair(root, parts, mats, -0.13, 0.66, -0.15, 0.088);
    addRearLensPair(root, parts, mats, 0.13, 0.66, -0.15, 0.088);
    addRearLensPair(root, parts, mats, -0.13, 0.42, -0.15, 0.088);
    addRearLensPair(root, parts, mats, 0.13, 0.42, -0.15, 0.082);
    return;
  }

  if (style === 'quad-vertical') {
    // Ultra floating vertical optical lens array
    const coords: Array<[number, number, number]> = [
      [-0.36, 0.84, 0.092],
      [-0.36, 0.62, 0.092],
      [-0.36, 0.40, 0.092],
      [-0.17, 0.72, 0.064],
      [-0.17, 0.50, 0.064],
    ];
    for (const [lx, ly, rad] of coords) {
      addRearLensPair(root, parts, mats, lx, ly, -0.125, rad);
    }
    return;
  }

  if (style === 'dual-island') {
    // Slim vertical pill camera module + dual oversized lenses + flash ring
    const pill = new THREE.Mesh(
      new THREE.ExtrudeGeometry(createRoundedRectShape(0.28, 0.62, 0.12), {
        depth: 0.055,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.012,
        bevelThickness: 0.012,
      }),
      mats.machinedMetal
    );
    pill.geometry.center();
    root.add(registerExplodablePart(parts, pill, [-0.32, 0.68, -0.115], [-0.14, 0.1, -0.92]));
    addRearLensPair(root, parts, mats, -0.32, 0.80, -0.148, 0.096);
    addRearLensPair(root, parts, mats, -0.32, 0.56, -0.148, 0.096);

    const flashDot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.02, 16),
      mats.emissiveAccent
    );
    flashDot.rotation.x = Math.PI / 2;
    root.add(registerExplodablePart(parts, flashDot, [-0.12, 0.76, -0.105], [0, 0.1, -0.88]));
    return;
  }

  if (style === 'rugged-octo') {
    // Rugged armored octagonal plateau + rear circular secondary micro-display
    const armorPlate = new THREE.Mesh(
      new THREE.ExtrudeGeometry(createRoundedRectShape(0.68, 0.54, 0.08), {
        depth: 0.075,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.018,
        bevelThickness: 0.018,
      }),
      mats.matteGrip
    );
    armorPlate.geometry.center();
    root.add(registerExplodablePart(parts, armorPlate, [0, 0.62, -0.12], [0, 0.12, -0.94]));

    const rearMiniScreen = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.03, 28),
      mats.oledScreen
    );
    rearMiniScreen.rotation.x = Math.PI / 2;
    root.add(registerExplodablePart(parts, rearMiniScreen, [0, 0.62, -0.16], [0, 0.12, -1.04]));

    addRearLensPair(root, parts, mats, -0.22, 0.72, -0.155, 0.075);
    addRearLensPair(root, parts, mats, 0.22, 0.72, -0.155, 0.075);
    addRearLensPair(root, parts, mats, 0.22, 0.50, -0.155, 0.068);
    return;
  }

  // Default: 'tri-pro' flagship plateau + 3 sapphire lenses
  const camPlateau = new THREE.Mesh(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.49, 0.53, 0.085), {
      depth: 0.06,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.014,
      bevelThickness: 0.014,
    }),
    mats.machinedMetal
  );
  camPlateau.geometry.center();
  root.add(registerExplodablePart(parts, camPlateau, [-0.25, 0.71, -0.12], [-0.14, 0.12, -0.95]));

  const lensCoords: Array<[number, number]> = [
    [-0.35, 0.81],
    [-0.35, 0.61],
    [-0.15, 0.71],
  ];
  for (const [lx, ly] of lensCoords) {
    addRearLensPair(root, parts, mats, lx, ly, -0.152, 0.09);
  }
}

function buildTitaniumSlateAssembly(
  mats: StudioMaterialLibrary,
  parts: THREE.Object3D[],
  options?: HardwareAssemblyOptions
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'TitaniumSlateAssembly';

  // 1. Chamfered Grade-5 Titanium / Anodized Aluminum Frame
  const frameShape = createRoundedRectShape(1.16, 2.28, 0.19);
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelSegments: 4,
    bevelSize: 0.022,
    bevelThickness: 0.022,
  });
  frameGeo.center();
  const frameMesh = new THREE.Mesh(frameGeo, mats.primaryBody);
  frameMesh.castShadow = true;
  root.add(registerExplodablePart(parts, frameMesh, [0, 0, 0], [0, 0, -0.2]));

  // 2. Internal Titanium Chassis Stack (revealed on Exploded View!)
  // Machined Grade-5 Titanium internal subframe plate
  const titaniumSubframe = new THREE.Mesh(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.96, 1.98, 0.11), {
      depth: 0.014,
      bevelEnabled: false,
    }),
    mats.machinedMetal
  );
  titaniumSubframe.geometry.center();
  root.add(registerExplodablePart(parts, titaniumSubframe, [0, 0, -0.025], [0, 0, -0.05]));

  // Stacked PCB Logic Board + Silicon SoC NPU Shield
  const pcbShape = createRoundedRectShape(0.92, 1.88, 0.1);
  const pcbMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(pcbShape, { depth: 0.028, bevelEnabled: false }),
    mats.pcbCore
  );
  pcbMesh.geometry.center();
  root.add(registerExplodablePart(parts, pcbMesh, [0, 0, 0.005], [0, 0, 0.12]));

  const socDieShield = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.32, 0.02),
    mats.machinedMetal
  );
  root.add(registerExplodablePart(parts, socDieShield, [0.16, 0.44, 0.022], [0.06, 0.04, 0.25]));

  // Copper Vapor Chamber Thermal Disperser
  const copperPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.66, 1.08, 0.022),
    mats.copperCore
  );
  root.add(registerExplodablePart(parts, copperPlate, [0, -0.08, 0.024], [0, 0, 0.38]));

  // High-Density L-Cell Lithium Battery & Taptic Engine Module
  const mainBatteryCell = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 1.08, 0.03),
    mats.matteGrip
  );
  root.add(registerExplodablePart(parts, mainBatteryCell, [-0.14, -0.22, -0.012], [-0.12, -0.04, -0.34]));

  const tapticEngine = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.15, 0.028),
    mats.machinedMetal
  );
  root.add(registerExplodablePart(parts, tapticEngine, [0, -0.82, -0.012], [0, -0.1, -0.34]));

  // Wireless MagSafe / Qi2 Charging Coil Ring
  const magRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.024, 12, 48),
    mats.machinedMetal
  );
  root.add(registerExplodablePart(parts, magRing, [0, -0.05, -0.055], [0, 0, -0.56]));

  // 3. Textured & Finish-Matched Back Frosted Glass Panel (uses UVs properly on planar front)
  const backGeo = new THREE.PlaneGeometry(1.06, 2.16);
  const backGlass = new THREE.Mesh(backGeo, mats.backGlassPanel);
  backGlass.rotation.y = Math.PI;
  root.add(registerExplodablePart(parts, backGlass, [0, 0, -0.095], [0, 0, -0.78]));

  // Rear structural trim plate backing behind the plane so back glass has solid thickness
  const backBacking = new THREE.Mesh(
    new THREE.ExtrudeGeometry(createRoundedRectShape(1.08, 2.18, 0.16), {
      depth: 0.016,
      bevelEnabled: false,
    }),
    mats.primaryBody
  );
  backBacking.geometry.center();
  root.add(registerExplodablePart(parts, backBacking, [0, 0, -0.084], [0, 0, -0.76]));

  // 4. Camera Island & Optical Sapphire Lenses matched to phone family
  addCameraIslandByStyle(root, parts, mats, options?.cameraStyle || 'tri-pro');

  // 5. Front OLED Display Layer
  const screenPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 2.14),
    mats.oledScreen
  );
  root.add(registerExplodablePart(parts, screenPlane, [0, 0, 0.086], [0, 0, 0.62]));

  // 6. Protective Anti-Reflective Sapphire Glass Cover
  const frontGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.08, 2.18),
    mats.opticalGlass
  );
  frontGlass.renderOrder = 5;
  root.add(registerExplodablePart(parts, frontGlass, [0, 0, 0.096], [0, 0, 0.88]));

  // Side Titanium Action & Volume Rails
  const actionBtn = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.28, 0.052),
    mats.emissiveAccent
  );
  root.add(registerExplodablePart(parts, actionBtn, [0.605, 0.34, 0], [0.28, 0, -0.2]));

  const volUp = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.19, 0.044),
    mats.machinedMetal
  );
  root.add(registerExplodablePart(parts, volUp, [-0.602, 0.44, 0], [-0.28, 0, -0.2]));

  const volDown = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.19, 0.044),
    mats.machinedMetal
  );
  root.add(registerExplodablePart(parts, volDown, [-0.602, 0.16, 0], [-0.28, 0, -0.2]));

  return root;
}

function buildCreatorDeckAssembly(
  mats: StudioMaterialLibrary,
  parts: THREE.Object3D[]
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'CreatorDeckAssembly';
  root.rotation.x = 0.24;

  const chassisGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(2.45, 1.32, 0.12), {
    depth: 0.2,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.025,
    bevelThickness: 0.025,
  });
  chassisGeo.center();
  const chassis = new THREE.Mesh(chassisGeo, mats.primaryBody);
  chassis.castShadow = true;
  root.add(registerExplodablePart(parts, chassis, [0, 0, 0], [0, -0.25, -0.2]));

  const plateMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.26, 1.12, 0.04),
    mats.copperCore
  );
  root.add(registerExplodablePart(parts, plateMesh, [0, 0, 0.08], [0, 0.08, 0.18]));

  const rows = 4;
  const cols = 11;
  const keyCount = rows * cols;
  const keyGeo = new THREE.BoxGeometry(0.155, 0.155, 0.12);
  const keysInstanced = new THREE.InstancedMesh(keyGeo, mats.secondaryTrim, keyCount);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const kx = -0.96 + c * 0.185;
      const ky = 0.34 - r * 0.22;
      dummy.position.set(kx, ky, 0);
      dummy.scale.set(r === 3 && c === 4 ? 1.8 : 1, 1, 1);
      dummy.updateMatrix();
      keysInstanced.setMatrixAt(idx++, dummy.matrix);
    }
  }
  keysInstanced.instanceMatrix.needsUpdate = true;
  keysInstanced.computeBoundingSphere();
  keysInstanced.castShadow = true;
  root.add(registerExplodablePart(parts, keysInstanced, [0, -0.02, 0.18], [0, 0.28, 0.56]));

  return root;
}

function buildMacbookProAssembly(
  mats: StudioMaterialLibrary,
  parts: THREE.Object3D[]
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'MacbookProAssembly';

  // 1. CNC Machined Aluminum Unibody Base Deck (2.18 wide x 1.48 deep x 0.072 thick)
  const deckGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(2.18, 1.48, 0.075), {
    depth: 0.068,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.012,
    bevelThickness: 0.012,
  });
  deckGeo.center();
  deckGeo.rotateX(Math.PI / 2);
  const deckMesh = new THREE.Mesh(deckGeo, mats.primaryBody);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  root.add(registerExplodablePart(parts, deckMesh, [0, -0.44, 0.24], [0, -0.18, 0.06]));

  // Subtle front thumb-scoop notch accent
  const thumbScoop = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.018, 0.036),
    mats.secondaryTrim
  );
  root.add(registerExplodablePart(parts, thumbScoop, [0, -0.408, 0.962], [0, -0.18, 0.14]));

  // 2. Removable Bottom Aluminum Enclosure Plate & 4 Corner Feet
  const bottomPlateGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(2.04, 1.36, 0.06), {
    depth: 0.022,
    bevelEnabled: false,
  });
  bottomPlateGeo.center();
  bottomPlateGeo.rotateX(Math.PI / 2);
  const bottomPlate = new THREE.Mesh(bottomPlateGeo, mats.machinedMetal);
  root.add(registerExplodablePart(parts, bottomPlate, [0, -0.486, 0.24], [0, -0.48, 0.04]));

  const footGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.016, 18);
  const footCoords: Array<[number, number]> = [
    [-0.86, -0.28],
    [0.86, -0.28],
    [-0.86, 0.76],
    [0.86, 0.76],
  ];
  for (const [fx, fz] of footCoords) {
    const foot = new THREE.Mesh(footGeo, mats.matteGrip);
    root.add(registerExplodablePart(parts, foot, [fx, -0.504, fz], [0, -0.54, 0.04]));
  }

  // 3. Internal Apple Silicon M-Series Architecture (revealed smoothly on Exploded View)
  const logicBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.64, 0.02, 0.42),
    mats.pcbCore
  );
  root.add(registerExplodablePart(parts, logicBoard, [0, -0.432, -0.12], [0, 0.12, -0.04]));

  const appleSiliconDie = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.026, 0.3),
    mats.machinedMetal
  );
  root.add(registerExplodablePart(parts, appleSiliconDie, [0, -0.415, -0.12], [0, 0.26, -0.04]));

  const heatpipe = new THREE.Mesh(
    new THREE.BoxGeometry(1.38, 0.016, 0.09),
    mats.copperCore
  );
  root.add(registerExplodablePart(parts, heatpipe, [0, -0.416, -0.22], [0, 0.34, -0.06]));

  for (const dir of [-1, 1] as const) {
    const fanHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.022, 24),
      mats.secondaryTrim
    );
    root.add(
      registerExplodablePart(parts, fanHousing, [dir * 0.62, -0.422, -0.18], [dir * 0.1, 0.34, -0.06])
    );

    const fanHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.026, 18),
      mats.machinedMetal
    );
    root.add(
      registerExplodablePart(parts, fanHub, [dir * 0.62, -0.418, -0.18], [dir * 0.1, 0.38, -0.06])
    );
  }

  // Multi-cell High-Density Battery Packs in palm-rest cavity
  for (const bx of [-0.62, 0, 0.62]) {
    const cell = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.024, 0.44),
      mats.matteGrip
    );
    root.add(registerExplodablePart(parts, cell, [bx, -0.436, 0.46], [bx * 0.08, 0.04, 0.14]));
  }

  // 4. Recessed Scissor-Switch Keyboard Well + InstancedMesh Keycaps + Side Acoustic Grilles
  const keyboardWell = new THREE.Mesh(
    new THREE.BoxGeometry(1.88, 0.01, 0.72),
    mats.secondaryTrim
  );
  root.add(registerExplodablePart(parts, keyboardWell, [0, -0.398, 0.0], [0, 0.3, 0.02]));

  const rows = 5;
  const cols = 14;
  const keyCount = rows * cols;
  const keyGeo = new THREE.BoxGeometry(0.112, 0.018, 0.108);
  const keysInstanced = new THREE.InstancedMesh(keyGeo, mats.matteGrip, keyCount);
  const dummy = new THREE.Object3D();
  let keyIdx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const kx = -0.845 + c * 0.13;
      const kz = -0.26 + r * 0.132;
      let scaleX = 1;
      if (r === 4 && c >= 4 && c <= 8) {
        // Spacebar span in middle columns
        scaleX = c === 6 ? 4.4 : 0.001;
      }
      dummy.position.set(kx, 0, kz);
      dummy.scale.set(scaleX, 1, 1);
      dummy.updateMatrix();
      keysInstanced.setMatrixAt(keyIdx++, dummy.matrix);
    }
  }
  keysInstanced.instanceMatrix.needsUpdate = true;
  keysInstanced.computeBoundingSphere();
  keysInstanced.castShadow = true;
  root.add(registerExplodablePart(parts, keysInstanced, [0, -0.392, 0.0], [0, 0.4, 0.02]));

  for (const dir of [-1, 1] as const) {
    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.008, 0.7),
      mats.secondaryTrim
    );
    root.add(registerExplodablePart(parts, grille, [dir * 1.01, -0.399, 0.0], [dir * 0.08, 0.3, 0.02]));
  }

  // Force Touch Glass Trackpad
  const trackpad = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.01, 0.48),
    mats.secondaryTrim
  );
  root.add(registerExplodablePart(parts, trackpad, [0, -0.398, 0.67], [0, 0.32, 0.16]));

  // 5. Left & Right Edge Ports (Thunderbolt, MagSafe 3, HDMI, SDXC, Audio)
  const portSpecs: Array<{ x: number; z: number; w: number; h: number }> = [
    { x: -1.095, z: -0.18, w: 0.014, h: 0.11 }, // MagSafe 3
    { x: -1.095, z: -0.02, w: 0.014, h: 0.075 }, // TB Left 1
    { x: -1.095, z: 0.1, w: 0.014, h: 0.075 }, // TB Left 2
    { x: 1.095, z: -0.16, w: 0.014, h: 0.12 }, // HDMI
    { x: 1.095, z: 0.0, w: 0.014, h: 0.075 }, // TB Right
    { x: 1.095, z: 0.14, w: 0.014, h: 0.13 }, // SDXC
  ];
  for (const p of portSpecs) {
    const portMesh = new THREE.Mesh(
      new THREE.BoxGeometry(p.w, 0.024, p.h),
      mats.matteGrip
    );
    const dir = p.x < 0 ? -1 : 1;
    root.add(
      registerExplodablePart(parts, portMesh, [p.x, -0.44, p.z], [dir * 0.16, -0.18, 0.06])
    );
  }

  // 6. Precision Black Anodized Clutch Hinge Barrel
  const hinge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 1.82, 22),
    mats.matteGrip
  );
  hinge.rotation.z = Math.PI / 2;
  root.add(registerExplodablePart(parts, hinge, [0, -0.4, -0.47], [0, 0.04, -0.18]));

  // 7. Liquid Retina XDR Display Lid Group tilted smoothly ~108° open
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, -0.4, -0.47);
  lidGroup.rotation.x = -0.31;
  root.add(lidGroup);

  const lidCenterY = 0.72;
  const lidGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(2.18, 1.44, 0.07), {
    depth: 0.032,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.008,
    bevelThickness: 0.008,
  });
  lidGeo.center();
  const lidShell = new THREE.Mesh(lidGeo, mats.primaryBody);
  lidShell.castShadow = true;
  lidGroup.add(registerExplodablePart(parts, lidShell, [0, lidCenterY, -0.022], [0, 0.14, -0.46]));

  // Polished metallic crest disc on outer aluminum back cover
  const lidCrest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.115, 0.006, 32),
    mats.machinedMetal
  );
  lidCrest.rotation.x = Math.PI / 2;
  lidGroup.add(registerExplodablePart(parts, lidCrest, [0, lidCenterY + 0.04, -0.044], [0, 0.14, -0.5]));

  // Slim Black Display Bezel Border
  const displayBezel = new THREE.Mesh(
    new THREE.PlaneGeometry(2.11, 1.37),
    mats.secondaryTrim
  );
  lidGroup.add(registerExplodablePart(parts, displayBezel, [0, lidCenterY, 0.001], [0, 0.14, -0.26]));

  // Liquid Retina XDR Panel (16:10 canvas texture)
  const retinaScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(2.03, 1.28),
    mats.oledScreen
  );
  lidGroup.add(registerExplodablePart(parts, retinaScreen, [0, lidCenterY, 0.005], [0, 0.14, -0.1]));

  // Anti-Reflective Display Glass Cover
  const displayGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(2.08, 1.34),
    mats.opticalGlass
  );
  displayGlass.renderOrder = 5;
  lidGroup.add(registerExplodablePart(parts, displayGlass, [0, lidCenterY, 0.011], [0, 0.14, 0.12]));

  return root;
}

function buildGanSmartHubAssembly(
  mats: StudioMaterialLibrary,
  parts: THREE.Object3D[]
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'GanSmartHubAssembly';

  const baseMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.74, 0.8, 0.16, 40),
    mats.matteGrip
  );
  baseMesh.castShadow = true;
  root.add(registerExplodablePart(parts, baseMesh, [0, -0.82, 0], [0, -0.35, 0]));

  const innerCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.52, 0.54, 1.25, 24),
    mats.copperCore
  );
  root.add(registerExplodablePart(parts, innerCore, [0, -0.05, 0], [0, 0.12, 0]));

  const shellGeo = new THREE.CylinderGeometry(0.78, 0.76, 1.48, 44, 1, false, -Math.PI / 2, Math.PI);
  const frontShell = new THREE.Mesh(shellGeo, mats.primaryBody);
  frontShell.castShadow = true;
  root.add(registerExplodablePart(parts, frontShell, [0, -0.05, 0], [0, 0, 0.55]));

  const backShell = new THREE.Mesh(shellGeo.clone(), mats.secondaryTrim);
  backShell.rotation.y = Math.PI;
  backShell.castShadow = true;
  root.add(registerExplodablePart(parts, backShell, [0, -0.05, 0], [0, 0, -0.55]));

  return root;
}

/**
 * Wraps an externally loaded .glb/.gltf THREE.Group, normalizing scale/centering
 * and safely tracking child geometries/materials/textures for cleanup.
 */
export function wrapExternalGltfAssembly(
  gltfRoot: THREE.Group,
  mats: StudioMaterialLibrary
): HardwareAssemblyHandle {
  const box = new THREE.Box3().setFromObject(gltfRoot);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(0.001, size.x, size.y, size.z);
  const targetScale = 2.28 / maxDim;

  gltfRoot.position.sub(center);
  gltfRoot.scale.setScalar(targetScale);

  gltfRoot.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of matList) {
        if (m && 'envMapIntensity' in m) {
          (m as THREE.MeshStandardMaterial).envMapIntensity = 1.05;
        }
      }
    }
  });

  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 3.4),
    mats.contactShadow
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, -1.25, 0);
  shadowPlane.renderOrder = 1;

  const wrapper = new THREE.Group();
  wrapper.add(gltfRoot);
  wrapper.add(shadowPlane);

  const dispose = () => {
    wrapper.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (obj !== shadowPlane && mesh.material) {
        const matArr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of matArr) {
          if (!m) continue;
          const std = m as THREE.MeshStandardMaterial;
          std.map?.dispose();
          std.normalMap?.dispose();
          std.roughnessMap?.dispose();
          std.metalnessMap?.dispose();
          std.emissiveMap?.dispose();
          m.dispose();
        }
      }
    });
  };

  return {
    group: wrapper,
    applyExplode: () => {},
    dispose,
  };
}

export function buildHardwareAssembly(
  modelKey: HardwareModelKey,
  mats: StudioMaterialLibrary,
  options?: HardwareAssemblyOptions
): HardwareAssemblyHandle {
  const parts: THREE.Object3D[] = [];
  let modelRoot: THREE.Group;

  switch (modelKey) {
    case 'audio-anc':
      modelRoot = buildAudioAncAssembly(mats, parts);
      break;
    case 'titanium-slate':
      modelRoot = buildTitaniumSlateAssembly(mats, parts, options);
      break;
    case 'macbook-pro':
      modelRoot = buildMacbookProAssembly(mats, parts);
      break;
    case 'creator-deck':
      modelRoot = buildCreatorDeckAssembly(mats, parts);
      break;
    case 'gan-smart-hub':
      modelRoot = buildGanSmartHubAssembly(mats, parts);
      break;
  }

  const shadowSize = modelKey === 'macbook-pro' ? 4.3 : 3.4;
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(shadowSize, shadowSize),
    mats.contactShadow
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, modelKey === 'macbook-pro' ? -0.62 : -1.25, 0);
  shadowPlane.renderOrder = 1;

  const wrapper = new THREE.Group();
  modelRoot.position.y -= 0.06;
  wrapper.add(modelRoot);
  wrapper.add(shadowPlane);

  const applyExplode = (amount: number) => {
    for (const part of parts) {
      const basePos = part.userData.basePos as [number, number, number] | undefined;
      const offset = part.userData.explodeOffset as [number, number, number] | undefined;
      if (!basePos || !offset) continue;
      const [nx, ny, nz] = computeExplodedPosition(basePos, offset, amount);
      part.position.set(nx, ny, nz);
    }
  };

  const dispose = () => {
    wrapper.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
  };

  return { group: wrapper, applyExplode, dispose };
}
