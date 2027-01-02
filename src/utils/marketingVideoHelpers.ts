import { MarketingVideo, Product } from '../types';

export interface LocalMarketingVideoPreset {
  id: string;
  label: string;
  labelAr: string;
  videoUrl: string;
  thumbnail: string;
  title: string;
  titleAr: string;
  description: string;
}

export const ACEFAST_E71_VIDEO_PATH = '/videos/acefast-e71-magnetic-camera-grip.mp4';
export const ACEFAST_E71_THUMBNAIL_PATH = '/images/acefast-e71-magnetic-camera-grip-thumb.jpg';

export const LOCAL_MARKETING_VIDEO_PRESETS: LocalMarketingVideoPreset[] = [
  {
    id: 'acefast-e71',
    label: 'ACEFAST E71 Magnetic Camera Grip',
    labelAr: 'قبضة التصوير ACEFAST E71',
    videoUrl: ACEFAST_E71_VIDEO_PATH,
    thumbnail: ACEFAST_E71_THUMBNAIL_PATH,
    title: 'ACEFAST E71 Magnetic Detachable Camera Grip — Hands-on',
    titleAr: 'معاينة قبضة التصوير المغناطيسية القابلة للفصل ACEFAST E71',
    description:
      'Unboxing and live demo of the ACEFAST E71 magnetic detachable phone grip with shutter button, stand mode, and power bank support.',
  },
  {
    id: 'oppo-reno16',
    label: 'OPPO Reno 16 Series 5G',
    labelAr: 'سلسلة OPPO Reno 16 5G',
    videoUrl: '/videos/oppo-reno16-series-5g.mp4',
    thumbnail: '/images/flagship_phone_studio_1796822590299.jpg',
    title: 'OPPO Reno 16 Series 5G — Official Promo',
    titleAr: 'العرض الرسمي لسلسلة OPPO Reno 16 5G',
    description: 'Hands-on overview of the OPPO Reno 16 Series 5G design and camera features.',
  },
];

const KNOWN_VIDEO_FILENAME_ALIASES: Record<string, string> = {
  'acefast-e71-holder-1.mp4': ACEFAST_E71_VIDEO_PATH,
  'acefast-e71-holder.mp4': ACEFAST_E71_VIDEO_PATH,
  'acefast-e71-holder-1-b1e017d5.mp4': ACEFAST_E71_VIDEO_PATH,
  'acefast-e71-magnetic-camera-grip.mp4': ACEFAST_E71_VIDEO_PATH,
  'oppo-reno16-series-5g.mp4': '/videos/oppo-reno16-series-5g.mp4',
};

/**
 * Converts an arbitrary local video filename into a lowercase, slugified `/videos/<slug>.mp4` path.
 * Maps known uploaded aliases (e.g. "acefast E71 holder (1).mp4") to their canonical local asset path.
 */
export function slugifyLocalVideoFilename(rawFileName: string): string {
  const baseName = rawFileName.trim().replace(/^.*[\\/]/, '');
  const dotIndex = baseName.lastIndexOf('.');
  const rawStem = dotIndex > 0 ? baseName.slice(0, dotIndex) : baseName;
  const rawExt = dotIndex > 0 ? baseName.slice(dotIndex + 1).toLowerCase() : 'mp4';
  const ext = ['mp4', 'webm', 'mov', 'm4v'].includes(rawExt) ? rawExt : 'mp4';

  const slug = rawStem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const fileName = `${slug || 'product-video'}.${ext}`;
  return KNOWN_VIDEO_FILENAME_ALIASES[fileName] || `/videos/${fileName}`;
}

/**
 * Returns true if the given product matches the ACEFAST E71 magnetic detachable phone grip listing.
 */
export function isAcefastE71Product(product: Pick<Product, 'name' | 'sku' | 'brand'>): boolean {
  const name = (product.name || '').toLowerCase();
  const sku = (product.sku || '').toLowerCase();
  if (/e71/.test(name) && (/acefast/.test(name) || /grip|holder|magnetic/.test(name))) {
    return true;
  }
  if (/acefast[\s_-]*e71/.test(sku) || sku === 'e71') {
    return true;
  }
  return /acefast\s*e71/.test(name);
}

/**
 * Finds the best matching store product ID for a given local video preset.
 */
export function findMatchingProductIdForVideoPreset(
  products: ReadonlyArray<Product>,
  presetId: string
): string {
  if (!Array.isArray(products) || products.length === 0) return '';
  if (presetId === 'acefast-e71') {
    const exactMatch = products.find((p) => isAcefastE71Product(p));
    if (exactMatch) return exactMatch.id;
    const fallbackMatch = products.find((p) =>
      /magnetic\s+detachable\s+phone\s+grip/i.test(p.name || '')
    );
    return fallbackMatch?.id || '';
  }
  if (presetId === 'oppo-reno16') {
    const match = products.find((p) => /reno\s*16/i.test(p.name || ''));
    return match?.id || '';
  }
  return '';
}

/**
 * Resolves the linked store product for a marketing video.
 * Checks explicit `linkedProductIds` first, then falls back to matching the ACEFAST E71 product
 * when playing the canonical ACEFAST E71 local asset.
 */
export function resolveLinkedProductForVideo(
  video: Pick<MarketingVideo, 'linkedProductIds' | 'videoUrl' | 'title'>,
  products: ReadonlyArray<Product>
): Product | undefined {
  if (!Array.isArray(products) || products.length === 0) return undefined;
  const ids = Array.isArray(video.linkedProductIds) ? video.linkedProductIds : [];
  if (ids.length > 0) {
    const explicit = products.find((p) => ids.includes(p.id));
    if (explicit) return explicit;
  }
  if (
    video.videoUrl === ACEFAST_E71_VIDEO_PATH ||
    /acefast\s*e71/i.test(video.title || '')
  ) {
    const matchedId = findMatchingProductIdForVideoPreset(products, 'acefast-e71');
    if (matchedId) {
      return products.find((p) => p.id === matchedId);
    }
  }
  return undefined;
}
