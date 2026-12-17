import * as THREE from 'three';
import type { HardwareFinishPreset } from '../../utils/studioShowcaseData';
import {
  blendHexColors,
  type StudioMaterialFinishMode,
  type StudioMaterialFinishPreset,
} from '../../utils/smartphone3dPreviewHelpers';

export interface PhoneSurfacePayload {
  id: string;
  brand: string;
  title: string;
  deviceKind?: 'smartphone' | 'macbook';
  storageLabel?: string;
  productImageUrl?: string;
  finishPreset: HardwareFinishPreset;
  backHex?: string;
  materialFinish?: StudioMaterialFinishPreset;
}

export interface StudioMaterialLibrary {
  primaryBody: THREE.MeshPhysicalMaterial;
  secondaryTrim: THREE.MeshStandardMaterial;
  backGlassPanel: THREE.MeshPhysicalMaterial;
  machinedMetal: THREE.MeshPhysicalMaterial;
  copperCore: THREE.MeshStandardMaterial;
  matteGrip: THREE.MeshStandardMaterial;
  opticalGlass: THREE.MeshPhysicalMaterial;
  oledScreen: THREE.MeshStandardMaterial;
  emissiveAccent: THREE.MeshStandardMaterial;
  pcbCore: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  textures: THREE.Texture[];
  updateFinish: (preset: HardwareFinishPreset, backHex?: string) => void;
  updatePhoneAppearance: (payload: PhoneSurfacePayload, onTextureReady?: () => void) => void;
  dispose: () => void;
}

function createBrushedMetalRoughnessTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#929292';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const lum = 128 + Math.floor(Math.sin(y * 1.9) * 18 + (Math.random() - 0.5) * 26);
      ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
      ctx.fillRect(0, y, 256, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createMatteCeramicRoughnessTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(256, 256);
    const data = img.data;
    // Deterministic micro-beaded matte grain without per-load flicker
    let seed = 1337;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const noise = (seed % 29) - 14;
      const lum = Math.max(120, Math.min(220, 178 + noise));
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBrushedCarbonTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#383838';
    ctx.fillRect(0, 0, 128, 128);
    const cell = 16;
    for (let y = 0; y < 128; y += cell) {
      for (let x = 0; x < 128; x += cell) {
        const isWarp = ((x / cell + y / cell) & 1) === 0;
        const grad = isWarp
          ? ctx.createLinearGradient(x, y, x + cell, y)
          : ctx.createLinearGradient(x, y, x, y + cell);
        if (isWarp) {
          grad.addColorStop(0, '#505050');
          grad.addColorStop(0.5, '#C8C8C8');
          grad.addColorStop(1, '#454545');
        } else {
          grad.addColorStop(0, '#303030');
          grad.addColorStop(0.5, '#8A8A8A');
          grad.addColorStop(1, '#282828');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, cell - 1, cell - 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawPhoneWallpaperCanvas(
  canvas: HTMLCanvasElement,
  opts: {
    brand: string;
    title: string;
    storageLabel?: string;
    accentHex: string;
    bodyHex: string;
    loadedImage?: HTMLImageElement | null;
  }
): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 1. Deep OLED Studio Backdrop
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#040813');
  bg.addColorStop(0.5, '#0B172B');
  bg.addColorStop(1, '#03060E');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 2. Ambient Accent Halo matching Finish Color
  const halo1 = ctx.createRadialGradient(w * 0.72, h * 0.28, w * 0.04, w * 0.72, h * 0.28, w * 0.65);
  halo1.addColorStop(0, `${opts.accentHex}70`);
  halo1.addColorStop(0.6, `${opts.bodyHex}30`);
  halo1.addColorStop(1, 'rgba(4, 8, 19, 0)');
  ctx.fillStyle = halo1;
  ctx.fillRect(0, 0, w, h);

  const halo2 = ctx.createRadialGradient(w * 0.24, h * 0.78, w * 0.04, w * 0.24, h * 0.78, w * 0.55);
  halo2.addColorStop(0, `${opts.bodyHex}55`);
  halo2.addColorStop(1, 'rgba(4, 8, 19, 0)');
  ctx.fillStyle = halo2;
  ctx.fillRect(0, 0, w, h);

  // 3. Real Product Hero Artwork Card framed with dark studio rim & subtle vignette
  if (opts.loadedImage && opts.loadedImage.naturalWidth > 0 && opts.loadedImage.naturalHeight > 0) {
    const padX = w * 0.1;
    const cardY = h * 0.315;
    const cardW = w - padX * 2;
    const cardH = h * 0.445;
    const radius = w * 0.065;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(padX, cardY, cardW, cardH, radius);
    ctx.clip();

    // Subtle dark backing + radial accent glow behind product asset
    const cardBg = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
    cardBg.addColorStop(0, '#0F172A');
    cardBg.addColorStop(1, '#050811');
    ctx.fillStyle = cardBg;
    ctx.fillRect(padX, cardY, cardW, cardH);

    // Contain-fit with soft margin so white-studio product shots sit like framed cards
    const imgRatio = opts.loadedImage.naturalWidth / opts.loadedImage.naturalHeight;
    const boxRatio = cardW / cardH;
    let drawW = cardW;
    let drawH = cardH;
    let drawX = padX;
    let drawY = cardY;

    if (imgRatio > boxRatio) {
      drawW = cardH * imgRatio;
      drawX = padX - (drawW - cardW) / 2;
    } else {
      drawH = cardW / imgRatio;
      drawY = cardY - (drawH - cardH) / 2;
    }

    ctx.drawImage(opts.loadedImage, drawX, drawY, drawW, drawH);

    // Edge-faded inner vignette so light studio backgrounds blend smoothly into OLED glass
    const innerEdge = ctx.createRadialGradient(
      w / 2,
      cardY + cardH * 0.48,
      cardW * 0.22,
      w / 2,
      cardY + cardH * 0.5,
      cardW * 0.85
    );
    innerEdge.addColorStop(0, 'rgba(5, 8, 17, 0)');
    innerEdge.addColorStop(0.7, 'rgba(5, 8, 17, 0.28)');
    innerEdge.addColorStop(1, 'rgba(3, 6, 14, 0.84)');
    ctx.fillStyle = innerEdge;
    ctx.fillRect(padX, cardY, cardW, cardH);

    // Top/bottom atmospheric scrim
    const cardGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
    cardGrad.addColorStop(0, 'rgba(3, 6, 14, 0.35)');
    cardGrad.addColorStop(0.35, 'rgba(3, 6, 14, 0)');
    cardGrad.addColorStop(0.68, 'rgba(3, 6, 14, 0.05)');
    cardGrad.addColorStop(1, 'rgba(3, 6, 14, 0.78)');
    ctx.fillStyle = cardGrad;
    ctx.fillRect(padX, cardY, cardW, cardH);
    ctx.restore();

    ctx.strokeStyle = `${opts.accentHex}66`;
    ctx.lineWidth = Math.max(2, w * 0.005);
    ctx.beginPath();
    ctx.roundRect(padX, cardY, cardW, cardH, radius);
    ctx.stroke();
  } else {
    // Clean geometric waveform widget when product image isn't loaded yet
    const padX = w * 0.11;
    const cardY = h * 0.56;
    const cardW = w - padX * 2;
    const cardH = h * 0.16;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(1.5, w * 0.004);
    ctx.beginPath();
    ctx.roundRect(padX, cardY, cardW, cardH, w * 0.04);
    ctx.stroke();

    ctx.fillStyle = opts.accentHex;
    const barCount = 18;
    const step = (cardW - w * 0.12) / barCount;
    for (let i = 0; i < barCount; i++) {
      const barH = h * (0.025 + Math.abs(Math.sin(i * 0.65)) * 0.068);
      ctx.fillRect(
        padX + w * 0.06 + i * step,
        cardY + cardH / 2 - barH / 2,
        Math.max(3, step * 0.48),
        barH
      );
    }
  }

  // 4. Dynamic Island Capsule & Status Header
  ctx.fillStyle = '#020408';
  ctx.beginPath();
  ctx.roundRect(w * 0.34, h * 0.036, w * 0.32, h * 0.034, h * 0.017);
  ctx.fill();

  // Clock Typography
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.font = `700 ${Math.round(w * 0.155)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('10:00', w / 2, h * 0.17);

  // Brand & Active Model Caption
  const brandText = (opts.brand || 'ON ALAA').toUpperCase().slice(0, 18);
  ctx.fillStyle = opts.accentHex;
  ctx.font = `700 ${Math.round(w * 0.046)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(brandText, w / 2, h * 0.222);

  const shortTitle = (opts.title || 'Flagship Edition').slice(0, 26);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.94)';
  ctx.font = `600 ${Math.round(w * 0.04)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(shortTitle, w / 2, h * 0.268);

  // Bottom Storage / Edition Readout & Home Bar
  if (opts.storageLabel) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(w * 0.26, h * 0.822, w * 0.48, h * 0.058, h * 0.029);
    ctx.fill();
    ctx.strokeStyle = `${opts.accentHex}70`;
    ctx.lineWidth = Math.max(1.5, w * 0.004);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(w * 0.042)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(opts.storageLabel.slice(0, 16), w / 2, h * 0.86);
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.roundRect(w * 0.33, h * 0.955, w * 0.34, h * 0.008, h * 0.004);
  ctx.fill();
}

function drawBackGlassCanvas(
  canvas: HTMLCanvasElement,
  opts: {
    brand: string;
    backHex: string;
    accentHex: string;
    loadedImage?: HTMLImageElement | null;
    materialMode?: StudioMaterialFinishMode;
  }
): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = opts.backHex || '#2A303D';
  ctx.fillRect(0, 0, w, h);

  // Material-finish surface overlay on rear glass/composite
  if (opts.materialMode === 'brushed-carbon') {
    const cell = 14;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const isWarp = ((x / cell + y / cell) & 1) === 0;
        ctx.fillStyle = isWarp ? 'rgba(255, 255, 255, 0.065)' : 'rgba(0, 0, 0, 0.22)';
        ctx.fillRect(x, y, cell - 1, cell - 1);
      }
    }
  } else if (opts.materialMode === 'matte-ceramic') {
    const matteMist = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.08, w * 0.5, h * 0.45, w * 0.9);
    matteMist.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    matteMist.addColorStop(1, 'rgba(226, 232, 240, 0.06)');
    ctx.fillStyle = matteMist;
    ctx.fillRect(0, 0, w, h);
  }

  // Sculpted studio sheen matching selected surface treatment
  const sheen = ctx.createLinearGradient(0, 0, w, h);
  if (opts.materialMode === 'mirror-titanium') {
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    sheen.addColorStop(0.32, 'rgba(255, 255, 255, 0.06)');
    sheen.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  } else if (opts.materialMode === 'matte-ceramic') {
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
    sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.01)');
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
  } else {
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.02)');
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
  }
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient finish contour glow
  const contour = ctx.createRadialGradient(w * 0.5, h * 0.54, w * 0.05, w * 0.5, h * 0.54, w * 0.65);
  contour.addColorStop(0, `${opts.accentHex}26`);
  contour.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = contour;
  ctx.fillRect(0, 0, w, h);

  // MagSafe/wireless alignment ring motif + laser-etched brand crest
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = Math.max(2, w * 0.008);
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.54, w * 0.23, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = Math.max(1.5, w * 0.006);
  ctx.beginPath();
  ctx.roundRect(w * 0.488, h * 0.79, w * 0.024, h * 0.065, w * 0.012);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.font = `700 ${Math.round(w * 0.088)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText((opts.brand || 'ON ALAA').toUpperCase().slice(0, 12), w / 2, h * 0.555);
}

function createOledScreenTexture(
  maxAnisotropy: number,
  _isSoftwareGl: boolean,
  opts: {
    brand: string;
    title: string;
    storageLabel?: string;
    accentHex: string;
    bodyHex: string;
    loadedImage?: HTMLImageElement | null;
  }
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  drawPhoneWallpaperCanvas(canvas, opts);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function drawMacbookWallpaperCanvas(
  canvas: HTMLCanvasElement,
  opts: {
    brand: string;
    title: string;
    storageLabel?: string;
    accentHex: string;
    bodyHex: string;
    loadedImage?: HTMLImageElement | null;
  }
): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 1. Deep Liquid Retina XDR Pro Studio Backdrop
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#040916');
  bg.addColorStop(0.45, '#0D1B36');
  bg.addColorStop(1, '#050A14');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Ambient mesh glow calibrated to MacBook finish
  const haloLeft = ctx.createRadialGradient(w * 0.25, h * 0.35, w * 0.03, w * 0.25, h * 0.35, w * 0.52);
  haloLeft.addColorStop(0, `${opts.accentHex}75`);
  haloLeft.addColorStop(1, 'rgba(4, 9, 22, 0)');
  ctx.fillStyle = haloLeft;
  ctx.fillRect(0, 0, w, h);

  const haloRight = ctx.createRadialGradient(w * 0.78, h * 0.65, w * 0.04, w * 0.78, h * 0.65, w * 0.48);
  haloRight.addColorStop(0, `${opts.bodyHex}66`);
  haloRight.addColorStop(1, 'rgba(4, 9, 22, 0)');
  ctx.fillStyle = haloRight;
  ctx.fillRect(0, 0, w, h);

  // 2. macOS Top Menu Bar + Authentic Top Notch
  ctx.fillStyle = 'rgba(2, 6, 16, 0.72)';
  ctx.fillRect(0, 0, w, h * 0.052);

  ctx.fillStyle = '#020408';
  ctx.beginPath();
  ctx.roundRect(w * 0.43, 0, w * 0.14, h * 0.056, [0, 0, 12, 12]);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.font = `700 ${Math.round(h * 0.024)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('ON ALAA STUDIO PRO', w * 0.03, h * 0.034);
  ctx.textAlign = 'right';
  ctx.fillText('10:00  100%  5G / Wi-Fi 7', w * 0.97, h * 0.034);

  // 3. Central Pro Studio Showcase Window
  const winX = w * 0.09;
  const winY = h * 0.12;
  const winW = w * 0.82;
  const winH = h * 0.71;

  ctx.save();
  ctx.fillStyle = 'rgba(9, 14, 28, 0.86)';
  ctx.beginPath();
  ctx.roundRect(winX, winY, winW, winH, 18);
  ctx.fill();
  ctx.strokeStyle = `${opts.accentHex}66`;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Window traffic dots
  const dotColors = ['#FF5F56', '#FFBD2E', '#27C93F'];
  dotColors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(winX + 24 + i * 18, winY + 22, 5.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Right-side spec telemetry column + Left-side hero preview
  const contentX = winX + 28;
  const contentY = winY + 54;
  const textColW = winW * 0.48;

  ctx.textAlign = 'left';
  ctx.fillStyle = opts.accentHex;
  ctx.font = `700 ${Math.round(h * 0.028)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText((opts.brand || 'APPLE').toUpperCase(), contentX, contentY + 18);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(h * 0.052)}px system-ui, -apple-system, sans-serif`;
  const titleWords = (opts.title || 'MacBook Pro').slice(0, 34);
  ctx.fillText(titleWords, contentX, contentY + 64, textColW);

  ctx.fillStyle = 'rgba(203, 213, 225, 0.9)';
  ctx.font = `600 ${Math.round(h * 0.032)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(opts.storageLabel || 'Liquid Retina XDR', contentX, contentY + 108, textColW);

  // Clean GPU benchmark bars inside window
  const barBaseY = contentY + 150;
  for (let i = 0; i < 16; i++) {
    const bh = 22 + Math.abs(Math.sin(i * 0.58)) * 78;
    ctx.fillStyle = i % 3 === 0 ? opts.accentHex : 'rgba(148, 163, 184, 0.55)';
    ctx.fillRect(contentX + i * 22, barBaseY + (100 - bh), 13, bh);
  }

  // Right framed product card inside window
  const artX = winX + winW * 0.55;
  const artY = winY + 48;
  const artW = winW * 0.41;
  const artH = winH - 76;

  ctx.beginPath();
  ctx.roundRect(artX, artY, artW, artH, 14);
  ctx.clip();
  ctx.fillStyle = '#070B14';
  ctx.fillRect(artX, artY, artW, artH);

  if (opts.loadedImage && opts.loadedImage.naturalWidth > 0 && opts.loadedImage.naturalHeight > 0) {
    const imgRatio = opts.loadedImage.naturalWidth / opts.loadedImage.naturalHeight;
    const boxRatio = artW / artH;
    let drawW = artW;
    let drawH = artH;
    let drawX = artX;
    let drawY = artY;
    if (imgRatio > boxRatio) {
      drawW = artH * imgRatio;
      drawX = artX - (drawW - artW) / 2;
    } else {
      drawH = artW / imgRatio;
      drawY = artY - (drawH - artH) / 2;
    }
    ctx.drawImage(opts.loadedImage, drawX, drawY, drawW, drawH);
  } else {
    const grad = ctx.createRadialGradient(
      artX + artW / 2,
      artY + artH / 2,
      12,
      artX + artW / 2,
      artY + artH / 2,
      artW * 0.6
    );
    grad.addColorStop(0, `${opts.accentHex}88`);
    grad.addColorStop(1, 'rgba(7, 11, 20, 0.2)');
    ctx.fillStyle = grad;
    ctx.fillRect(artX, artY, artW, artH);
  }
  ctx.restore();

  // 4. Crisp Minimal macOS Dock at bottom
  const dockW = w * 0.44;
  const dockH = h * 0.088;
  const dockX = (w - dockW) / 2;
  const dockY = h * 0.878;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.beginPath();
  ctx.roundRect(dockX, dockY, dockW, dockH, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const dockPalette = ['#38BDF8', '#10B981', '#F59E0B', '#EC4899', '#818CF8', '#E2E8F0'];
  const iconSize = dockH * 0.62;
  const gap = (dockW - dockPalette.length * iconSize) / (dockPalette.length + 1);
  dockPalette.forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.beginPath();
    ctx.roundRect(
      dockX + gap + idx * (iconSize + gap),
      dockY + (dockH - iconSize) / 2,
      iconSize,
      iconSize,
      8
    );
    ctx.fill();
  });
}

function createMacbookScreenTexture(
  maxAnisotropy: number,
  opts: {
    brand: string;
    title: string;
    storageLabel?: string;
    accentHex: string;
    bodyHex: string;
    loadedImage?: HTMLImageElement | null;
  }
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  drawMacbookWallpaperCanvas(canvas, opts);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createBackGlassTexture(
  maxAnisotropy: number,
  _isSoftwareGl: boolean,
  opts: {
    brand: string;
    backHex: string;
    accentHex: string;
    loadedImage?: HTMLImageElement | null;
    materialMode?: StudioMaterialFinishMode;
  }
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  drawBackGlassCanvas(canvas, opts);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStudioMaterialLibrary(
  initialFinish: HardwareFinishPreset,
  isSoftwareGl: boolean,
  maxAnisotropy: number
): StudioMaterialLibrary {
  const brushedTex = createBrushedMetalRoughnessTexture(maxAnisotropy);
  const ceramicTex = createMatteCeramicRoughnessTexture(maxAnisotropy);
  const carbonWeaveTex = createBrushedCarbonTexture(maxAnisotropy);
  let activeTextureMode: string = 'brushed';

  let oledTex = createOledScreenTexture(maxAnisotropy, isSoftwareGl, {
    brand: 'ON ALAA',
    title: initialFinish.labelEn,
    accentHex: initialFinish.accentHex,
    bodyHex: initialFinish.bodyHex,
  });
  let backGlassTex = createBackGlassTexture(maxAnisotropy, isSoftwareGl, {
    brand: 'ON ALAA',
    backHex: initialFinish.bodyHex,
    accentHex: initialFinish.accentHex,
  });
  const shadowTex = createContactShadowTexture();

  let surfaceUpdateSeq = 0;
  let lastSurfaceSignature = '';

  const primaryBody = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialFinish.bodyHex),
    metalness: initialFinish.metalness,
    roughness: initialFinish.roughness,
    roughnessMap: brushedTex,
    anisotropy: isSoftwareGl ? 0 : 0.75,
    clearcoat: initialFinish.clearcoat,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.2,
  });

  const secondaryTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialFinish.secondaryHex),
    metalness: 0.55,
    roughness: 0.36,
    envMapIntensity: 1.0,
  });

  const backGlassPanel = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#FFFFFF'),
    map: backGlassTex,
    metalness: 0.25,
    roughness: Math.min(0.42, Math.max(0.14, initialFinish.roughness)),
    clearcoat: Math.max(0.65, initialFinish.clearcoat),
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.15,
  });

  const machinedMetal = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#B8C0CC'),
    metalness: 0.94,
    roughness: 0.18,
    roughnessMap: brushedTex,
    anisotropy: isSoftwareGl ? 0 : 0.8,
    clearcoat: 0.3,
    envMapIntensity: 1.3,
  });

  const copperCore = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#C87D55'),
    metalness: 0.9,
    roughness: 0.26,
    envMapIntensity: 1.25,
  });

  const matteGrip = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#141820'),
    metalness: 0.06,
    roughness: 0.74,
    envMapIntensity: 0.85,
  });

  const opticalGlass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#E2F1FF'),
    metalness: 0,
    roughness: 0.05,
    transmission: isSoftwareGl ? 0 : 0.9,
    transparent: true,
    opacity: isSoftwareGl ? 0.34 : 1,
    ior: 1.54,
    thickness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    depthWrite: false,
    envMapIntensity: 1.4,
  });

  const oledScreen = new THREE.MeshStandardMaterial({
    map: oledTex,
    emissiveMap: oledTex,
    emissive: new THREE.Color('#FFFFFF'),
    emissiveIntensity: 0.78,
    metalness: 0.08,
    roughness: 0.12,
  });

  const emissiveAccent = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialFinish.accentHex),
    emissive: new THREE.Color(initialFinish.emissiveHex),
    emissiveIntensity: 1.45,
    metalness: 0.2,
    roughness: 0.25,
  });

  const pcbCore = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#0E3B2E'),
    metalness: 0.35,
    roughness: 0.42,
    envMapIntensity: 0.9,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });

  const allMaterials: THREE.Material[] = [
    primaryBody,
    secondaryTrim,
    backGlassPanel,
    machinedMetal,
    copperCore,
    matteGrip,
    opticalGlass,
    oledScreen,
    emissiveAccent,
    pcbCore,
    contactShadow,
  ];

  const applyNewScreenTextures = (
    payload: PhoneSurfacePayload,
    loadedImage: HTMLImageElement | null
  ) => {
    const prevOled = oledTex;
    const prevBack = backGlassTex;
    const matPreset = payload.materialFinish;
    const resolvedBackHex =
      matPreset?.tintHex && matPreset.tintMixRatio > 0
        ? blendHexColors(
            payload.backHex || payload.finishPreset.bodyHex,
            matPreset.tintHex,
            matPreset.tintMixRatio
          )
        : payload.backHex || payload.finishPreset.bodyHex;

    oledTex =
      payload.deviceKind === 'macbook'
        ? createMacbookScreenTexture(maxAnisotropy, {
            brand: payload.brand,
            title: payload.title,
            storageLabel: payload.storageLabel,
            accentHex: payload.finishPreset.accentHex,
            bodyHex: payload.finishPreset.bodyHex,
            loadedImage,
          })
        : createOledScreenTexture(maxAnisotropy, isSoftwareGl, {
            brand: payload.brand,
            title: payload.title,
            storageLabel: payload.storageLabel,
            accentHex: payload.finishPreset.accentHex,
            bodyHex: payload.finishPreset.bodyHex,
            loadedImage,
          });
    oledScreen.map = oledTex;
    oledScreen.emissiveMap = oledTex;
    oledScreen.needsUpdate = true;

    backGlassTex = createBackGlassTexture(maxAnisotropy, isSoftwareGl, {
      brand: payload.brand,
      backHex: resolvedBackHex,
      accentHex: payload.finishPreset.accentHex,
      loadedImage,
      materialMode: matPreset?.id,
    });
    backGlassPanel.map = backGlassTex;
    backGlassPanel.metalness = matPreset ? matPreset.backMetalness : 0.25;
    backGlassPanel.roughness = matPreset
      ? matPreset.backRoughness
      : Math.min(0.45, Math.max(0.14, payload.finishPreset.roughness));
    backGlassPanel.clearcoat = matPreset
      ? matPreset.backClearcoat
      : Math.max(0.65, payload.finishPreset.clearcoat);
    backGlassPanel.clearcoatRoughness = matPreset ? matPreset.backClearcoatRoughness : 0.12;
    backGlassPanel.envMapIntensity = matPreset ? matPreset.envMapIntensity : 1.15;
    backGlassPanel.needsUpdate = true;

    prevOled.dispose();
    prevBack.dispose();
  };

  const applyPrimarySurfaceMaps = (mode?: StudioMaterialFinishMode) => {
    const nextMode = mode || 'brushed';
    if (activeTextureMode === nextMode) return;
    activeTextureMode = nextMode;

    if (nextMode === 'matte-ceramic') {
      primaryBody.roughnessMap = ceramicTex;
      primaryBody.bumpMap = ceramicTex;
      primaryBody.bumpScale = 0.008;
    } else if (nextMode === 'mirror-titanium') {
      primaryBody.roughnessMap = null;
      primaryBody.bumpMap = null;
      primaryBody.bumpScale = 0;
    } else if (nextMode === 'brushed-carbon') {
      primaryBody.roughnessMap = carbonWeaveTex;
      primaryBody.bumpMap = carbonWeaveTex;
      primaryBody.bumpScale = 0.022;
    } else {
      primaryBody.roughnessMap = brushedTex;
      primaryBody.bumpMap = null;
      primaryBody.bumpScale = 0;
    }
    primaryBody.needsUpdate = true;
  };

  const updateFinishColors = (
    preset: HardwareFinishPreset,
    backHex?: string,
    materialFinish?: StudioMaterialFinishPreset
  ) => {
    const bodyHex =
      materialFinish?.tintHex && materialFinish.tintMixRatio > 0
        ? blendHexColors(preset.bodyHex, materialFinish.tintHex, materialFinish.tintMixRatio)
        : preset.bodyHex;

    primaryBody.color.set(bodyHex);
    primaryBody.metalness = materialFinish ? materialFinish.metalness : preset.metalness;
    primaryBody.roughness = materialFinish ? materialFinish.roughness : preset.roughness;
    primaryBody.clearcoat = materialFinish ? materialFinish.clearcoat : preset.clearcoat;
    primaryBody.clearcoatRoughness = materialFinish ? materialFinish.clearcoatRoughness : 0.16;
    primaryBody.envMapIntensity = materialFinish ? materialFinish.envMapIntensity : 1.2;
    primaryBody.anisotropy = isSoftwareGl
      ? 0
      : materialFinish
      ? materialFinish.anisotropy
      : 0.75;
    applyPrimarySurfaceMaps(materialFinish?.id);

    secondaryTrim.color.set(
      materialFinish?.tintHex && materialFinish.tintMixRatio > 0
        ? blendHexColors(preset.secondaryHex, materialFinish.tintHex, materialFinish.tintMixRatio * 0.5)
        : preset.secondaryHex
    );

    machinedMetal.color.set(materialFinish?.machinedMetalHex || '#B8C0CC');
    machinedMetal.metalness = materialFinish ? materialFinish.machinedMetalness : 0.94;
    machinedMetal.roughness = materialFinish ? materialFinish.machinedRoughness : 0.18;
    machinedMetal.clearcoat = materialFinish ? materialFinish.machinedClearcoat : 0.3;

    emissiveAccent.color.set(preset.accentHex);
    emissiveAccent.emissive.set(preset.emissiveHex);

    if (materialFinish) {
      backGlassPanel.metalness = materialFinish.backMetalness;
      backGlassPanel.roughness = materialFinish.backRoughness;
      backGlassPanel.clearcoat = materialFinish.backClearcoat;
      backGlassPanel.clearcoatRoughness = materialFinish.backClearcoatRoughness;
      backGlassPanel.envMapIntensity = materialFinish.envMapIntensity;
    } else if (backHex) {
      backGlassPanel.roughness = Math.min(0.45, Math.max(0.14, preset.roughness));
      backGlassPanel.clearcoat = Math.max(0.65, preset.clearcoat);
    }
  };

  return {
    primaryBody,
    secondaryTrim,
    backGlassPanel,
    machinedMetal,
    copperCore,
    matteGrip,
    opticalGlass,
    oledScreen,
    emissiveAccent,
    pcbCore,
    contactShadow,
    textures: [brushedTex, ceramicTex, carbonWeaveTex, shadowTex],
    updateFinish: updateFinishColors,
    updatePhoneAppearance: (payload: PhoneSurfacePayload, onTextureReady?: () => void) => {
      updateFinishColors(payload.finishPreset, payload.backHex, payload.materialFinish);

      const sig = `${payload.id}|${payload.deviceKind || 'smartphone'}|${payload.brand}|${payload.title}|${payload.storageLabel || ''}|${payload.productImageUrl || ''}|${payload.finishPreset.id}|${payload.backHex || ''}|${payload.materialFinish?.id || ''}`;
      if (sig === lastSurfaceSignature) {
        return;
      }
      lastSurfaceSignature = sig;
      const seq = ++surfaceUpdateSeq;

      // Immediately render clean fallback texture branded for this phone
      applyNewScreenTextures(payload, null);
      onTextureReady?.();

      const imgUrl = payload.productImageUrl?.trim();
      if (!imgUrl || typeof Image === 'undefined') {
        return;
      }

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (seq !== surfaceUpdateSeq) return;
        applyNewScreenTextures(payload, img);
        onTextureReady?.();
      };
      img.onerror = () => {
        // Fallback screen canvas already applied synchronously
      };
      img.src = imgUrl;
    },
    dispose: () => {
      surfaceUpdateSeq += 1;
      for (const mat of allMaterials) mat.dispose();
      brushedTex.dispose();
      ceramicTex.dispose();
      carbonWeaveTex.dispose();
      shadowTex.dispose();
      oledTex.dispose();
      backGlassTex.dispose();
    },
  };
}

export function disposeObjectHierarchy(root: THREE.Object3D): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
  });
}
