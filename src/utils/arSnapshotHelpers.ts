import type { Language } from '../types';

export type ArBackdropStyle = 'camera' | 'ar-grid';

export interface ArRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export interface ArContainRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export interface BuildArSnapshotFilenameParams {
  brand?: string;
  productName: string;
  colorName?: string;
  storageLabel?: string;
  presetId?: string;
}

function slugSegment(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Generates a clean, filesystem-safe PNG filename for downloaded AR phone snapshots.
 */
export function buildArSnapshotFilename(params: BuildArSnapshotFilenameParams): string {
  const brandSlug = slugSegment(params.brand);
  const nameSlug = slugSegment(params.productName);
  const colorSlug = slugSegment(params.colorName);
  const storageSlug = slugSegment(params.storageLabel);
  const presetSlug = slugSegment(params.presetId);

  const parts: string[] = ['on-alaa'];
  if (brandSlug && !nameSlug.startsWith(brandSlug)) {
    parts.push(brandSlug);
  }
  if (nameSlug) {
    parts.push(nameSlug.slice(0, 48).replace(/-+$/g, ''));
  } else {
    parts.push('flagship-phone');
  }
  if (colorSlug && !nameSlug.includes(colorSlug)) {
    parts.push(colorSlug);
  }
  if (storageSlug && !nameSlug.includes(storageSlug)) {
    parts.push(storageSlug);
  }
  if (presetSlug && presetSlug !== 'three-quarter') {
    parts.push(presetSlug);
  }
  parts.push('ar-snapshot');

  return `${parts.join('-')}.png`;
}

/**
 * Computes object-cover crop/draw coordinates so live AR camera video fills any snapshot
 * canvas aspect ratio without distortion.
 */
export function computeObjectCoverRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number
): ArRect {
  const sw = Math.max(1, sourceWidth);
  const sh = Math.max(1, sourceHeight);
  const dw = Math.max(1, targetWidth);
  const dh = Math.max(1, targetHeight);

  const srcAspect = sw / sh;
  const dstAspect = dw / dh;

  if (srcAspect > dstAspect) {
    const cropW = sh * dstAspect;
    return {
      sx: (sw - cropW) / 2,
      sy: 0,
      sw: cropW,
      sh,
      dx: 0,
      dy: 0,
      dw,
      dh,
    };
  }

  const cropH = sw / dstAspect;
  return {
    sx: 0,
    sy: (sh - cropH) / 2,
    sw,
    sh: cropH,
    dx: 0,
    dy: 0,
    dw,
    dh,
  };
}

/**
 * Computes object-contain destination bounds inside the AR frame with headroom for the HUD badge.
 */
export function computeContainPlacement(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  paddingRatio: number = 0.08
): ArContainRect {
  const sw = Math.max(1, sourceWidth);
  const sh = Math.max(1, sourceHeight);
  const pad = Math.min(0.35, Math.max(0, Number.isFinite(paddingRatio) ? paddingRatio : 0.08));

  const availW = targetWidth * (1 - pad * 2);
  const availH = targetHeight * (1 - pad * 2);
  const scale = Math.min(availW / sw, availH / sh);

  const dw = sw * scale;
  const dh = sh * scale;

  return {
    dx: (targetWidth - dw) / 2,
    dy: (targetHeight - dh) / 2 - targetHeight * 0.02,
    dw,
    dh,
  };
}

export interface ArHudCaption {
  badge: string;
  headline: string;
  subline: string;
}

export function formatArHudCaption(params: {
  productName: string;
  colorName?: string;
  storageLabel?: string;
  presetLabel?: string;
  lang: Language;
  storeName?: string;
}): ArHudCaption {
  const isAr = params.lang === 'ar';
  const badge = isAr
    ? `معاينة AR · ${params.storeName || 'ON ALAA STORE'}`
    : `AR SNAPSHOT · ${params.storeName || 'ON ALAA STORE'}`;

  const headline = (params.productName || 'Flagship Smartphone').trim().slice(0, 56);
  const metaParts = [params.colorName, params.storageLabel, params.presetLabel]
    .map((p) => (p || '').trim())
    .filter(Boolean);

  const subline =
    metaParts.length > 0
      ? metaParts.join(' · ')
      : isAr
      ? 'مقياس حقيقي 1:1'
      : '1:1 Spatial Scale Preview';

  return { badge, headline, subline };
}

export function drawArBackdropToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: {
    style: ArBackdropStyle;
    accentHex?: string;
    videoEl?: HTMLVideoElement | null;
  }
): void {
  const accent = options.accentHex || '#38BDF8';
  const video = options.videoEl;

  if (
    options.style === 'camera' &&
    video &&
    video.readyState >= 2 &&
    video.videoWidth > 0 &&
    video.videoHeight > 0
  ) {
    const rect = computeObjectCoverRect(video.videoWidth, video.videoHeight, width, height);
    ctx.drawImage(video, rect.sx, rect.sy, rect.sw, rect.sh, rect.dx, rect.dy, rect.dw, rect.dh);

    // Subtle atmospheric contrast vignette around camera edges
    const camVignette = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.28,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72
    );
    camVignette.addColorStop(0, 'rgba(6, 10, 19, 0)');
    camVignette.addColorStop(1, 'rgba(6, 10, 19, 0.45)');
    ctx.fillStyle = camVignette;
    ctx.fillRect(0, 0, width, height);
  } else {
    // Deep studio spatial tabletop backdrop with subtle calibrated AR plane grid
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#070C17');
    bg.addColorStop(0.58, '#0D172B');
    bg.addColorStop(1, '#050811');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const halo = ctx.createRadialGradient(
      width * 0.5,
      height * 0.44,
      width * 0.04,
      width * 0.5,
      height * 0.44,
      width * 0.52
    );
    halo.addColorStop(0, `${accent}33`);
    halo.addColorStop(0.6, 'rgba(0, 112, 243, 0.10)');
    halo.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);

    // Subtle perspective AR floor grid in lower third
    const horizonY = height * 0.68;
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    const cols = 10;
    for (let i = -cols; i <= cols; i++) {
      ctx.beginPath();
      ctx.moveTo(width / 2 + i * (width * 0.06), horizonY);
      ctx.lineTo(width / 2 + i * (width * 0.18), height);
      ctx.stroke();
    }
    const rows = 5;
    for (let r = 0; r <= rows; r++) {
      const t = (r / rows) * (r / rows);
      const ry = horizonY + t * (height - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(width, ry);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Calibrated circular AR anchor reticle beneath the floating hardware model
  const reticleCx = width * 0.5;
  const reticleCy = height * 0.77;
  ctx.save();
  ctx.translate(reticleCx, reticleCy);
  ctx.scale(1, 0.28);
  ctx.strokeStyle = `${accent}AA`;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, Math.min(width, height) * 0.21, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, Math.min(width, height) * 0.13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Four minimal AR viewfinder corner brackets
  const margin = Math.round(Math.min(width, height) * 0.03);
  const bracketLen = Math.round(Math.min(width, height) * 0.042);
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 2;
  const corners: Array<[number, number, number, number]> = [
    [margin, margin, 1, 1],
    [width - margin, margin, -1, 1],
    [margin, height - margin, 1, -1],
    [width - margin, height - margin, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * bracketLen);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * bracketLen, cy);
    ctx.stroke();
  }
  ctx.restore();
}

export interface ComposeArSnapshotParams {
  foregroundCanvas?: HTMLCanvasElement | null;
  fallbackImage?: HTMLImageElement | null;
  width?: number;
  height?: number;
  backdropStyle: ArBackdropStyle;
  videoEl?: HTMLVideoElement | null;
  productName: string;
  brand?: string;
  colorName?: string;
  storageLabel?: string;
  presetId?: string;
  presetLabel?: string;
  accentHex?: string;
  lang: Language;
  storeName?: string;
}

export interface ComposeArSnapshotResult {
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
  usedLiveCamera: boolean;
}

/**
 * Composites an interactive 3D smartphone frame (or fallback asset) onto an AR spatial/camera
 * backdrop with calibrated corner brackets and product stamp, returning a PNG data URL.
 */
export function composeArSnapshot(params: ComposeArSnapshotParams): ComposeArSnapshotResult | null {
  if (typeof document === 'undefined') return null;

  const width = Math.max(640, params.width || 1200);
  const height = Math.max(480, params.height || 900);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;

  const ctx = out.getContext('2d');
  if (!ctx) return null;

  const videoReady = Boolean(
    params.backdropStyle === 'camera' &&
      params.videoEl &&
      params.videoEl.readyState >= 2 &&
      params.videoEl.videoWidth > 0
  );

  drawArBackdropToCanvas(ctx, width, height, {
    style: videoReady ? 'camera' : 'ar-grid',
    accentHex: params.accentHex,
    videoEl: params.videoEl,
  });

  if (params.foregroundCanvas && params.foregroundCanvas.width > 0 && params.foregroundCanvas.height > 0) {
    const place = computeContainPlacement(
      params.foregroundCanvas.width,
      params.foregroundCanvas.height,
      width,
      height,
      0.06
    );
    ctx.drawImage(params.foregroundCanvas, place.dx, place.dy, place.dw, place.dh);
  } else if (
    params.fallbackImage &&
    params.fallbackImage.naturalWidth > 0 &&
    params.fallbackImage.naturalHeight > 0
  ) {
    const place = computeContainPlacement(
      params.fallbackImage.naturalWidth,
      params.fallbackImage.naturalHeight,
      width,
      height,
      0.16
    );
    ctx.drawImage(params.fallbackImage, place.dx, place.dy, place.dw, place.dh);
  }

  // Bottom editorial AR stamp
  const caption = formatArHudCaption({
    productName: params.productName,
    colorName: params.colorName,
    storageLabel: params.storageLabel,
    presetLabel: params.presetLabel,
    lang: params.lang,
    storeName: params.storeName,
  });

  const barH = 90;
  const barY = height - barH - 44;
  const barX = 64;
  const barW = width - barX * 2;

  ctx.save();
  ctx.fillStyle = 'rgba(10, 15, 44, 0.86)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = params.accentHex || '#38BDF8';
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(caption.badge.toUpperCase(), barX + 24, barY + 29);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(caption.headline, barX + 24, barY + 57);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(caption.subline, barX + 24, barY + 78);

  ctx.restore();

  const filename = buildArSnapshotFilename({
    brand: params.brand,
    productName: params.productName,
    colorName: params.colorName,
    storageLabel: params.storageLabel,
    presetId: params.presetId,
  });

  return {
    dataUrl: out.toDataURL('image/png'),
    filename,
    width,
    height,
    usedLiveCamera: videoReady,
  };
}

export function triggerSnapshotDownload(dataUrl: string, filename: string): boolean {
  if (typeof document === 'undefined' || !dataUrl) return false;
  try {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch {
    return false;
  }
}
