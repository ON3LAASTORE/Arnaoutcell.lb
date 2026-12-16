export type ArQuickLookPlatform =
  | 'ios-quicklook'
  | 'android-scene-viewer'
  | 'web-ar-stage';

export interface DetectArPlatformParams {
  userAgent?: string;
  maxTouchPoints?: number;
  supportsRelAr?: boolean;
}

export function detectArQuickLookPlatform(
  params: DetectArPlatformParams = {}
): ArQuickLookPlatform {
  const ua =
    params.userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  const touchPoints =
    params.maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0);

  const isAppleMobile =
    /\b(iPhone|iPad|iPod)\b/i.test(ua) ||
    (/\bMacintosh\b/i.test(ua) && touchPoints > 1);

  if (isAppleMobile && params.supportsRelAr !== false) {
    return 'ios-quicklook';
  }

  if (/\bAndroid\b/i.test(ua)) {
    return 'android-scene-viewer';
  }

  return 'web-ar-stage';
}

export function supportsIosRelArDom(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const anchor = document.createElement('a');
    return Boolean(anchor.relList && typeof anchor.relList.supports === 'function' && anchor.relList.supports('ar'));
  } catch {
    return false;
  }
}

function slugPart(raw?: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildArUsdzFilename(params: {
  brand?: string;
  productName: string;
  colorName?: string;
}): string {
  const brandSlug = slugPart(params.brand);
  const nameSlug = slugPart(params.productName);
  const colorSlug = slugPart(params.colorName);

  const parts: string[] = ['on-alaa'];
  if (brandSlug && !nameSlug.startsWith(brandSlug)) {
    parts.push(brandSlug);
  }
  parts.push(nameSlug ? nameSlug.slice(0, 44).replace(/-+$/g, '') : 'phone-3d');
  if (colorSlug && !nameSlug.includes(colorSlug)) {
    parts.push(colorSlug);
  }
  return `${parts.join('-')}.usdz`;
}

export function buildIosQuickLookHref(blobUrl: string): string {
  const clean = (blobUrl || '').trim();
  if (!clean) return '';
  return clean.includes('#') ? clean : `${clean}#allowsContentScaling=1`;
}

export function buildAndroidSceneViewerIntentUrl(params: {
  modelUrl?: string;
  title: string;
  fallbackUrl?: string;
}): string | null {
  const modelUrl = (params.modelUrl || '').trim();
  if (!/^https?:\/\//i.test(modelUrl)) {
    return null;
  }

  const query = new URLSearchParams({
    file: modelUrl,
    mode: 'ar_preferred',
    title: (params.title || '3D Smartphone Preview').trim().slice(0, 80),
  });

  const fallback =
    params.fallbackUrl && /^https?:\/\//i.test(params.fallbackUrl)
      ? `;S.browser_fallback_url=${encodeURIComponent(params.fallbackUrl)}`
      : '';

  return `intent://arvr.google.com/scene-viewer/1.0?${query.toString()}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW${fallback};end;`;
}
