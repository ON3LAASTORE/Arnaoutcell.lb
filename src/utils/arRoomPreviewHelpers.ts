import type { Category, Language, Product } from '../types';
import { isMobilePhoneProduct } from './mobilePhoneShowcase';
import { isMacbookProduct } from './viewer3dStudioHelpers';
import type { HardwareModelKey } from './studioShowcaseData';
import type {
  StudioLightingMode,
  StudioLightingPreset,
} from './smartphone3dPreviewHelpers';

export type ArRoomDeviceKind = 'smartphone' | 'macbook';
export type ArDeskSurfaceId = 'camera' | 'walnut-desk' | 'studio-slate';

export const AR_MIN_SCALE = 0.7;
export const AR_MAX_SCALE = 1.4;
export const AR_DEFAULT_SCALE = 1.0;
export const AR_SCALE_STEP = 0.1;

export const AR_SMARTPHONE_BASE_DISTANCE = 5.4;
export const AR_LAPTOP_BASE_DISTANCE = 6.2;

export const AR_AMBIENT_MIN = 0.25;
export const AR_AMBIENT_MAX = 1.6;
export const AR_AMBIENT_DEFAULT = 1.0;
export const AR_AMBIENT_STEP = 0.05;

export const AR_SHADOW_MIN = 0.0;
export const AR_SHADOW_MAX = 1.0;
export const AR_SHADOW_DEFAULT = 0.65;
export const AR_SHADOW_STEP = 0.05;

const PHONE_ACCESSORY_EXCLUSION_PATTERN =
  /\b(case|cover|bumper|sleeve|pouch|strap|lanyard|screen\s*protector|tempered\s*glass|lens\s*protector|film|charger|charging\s*(?:pad|dock|stand|station)|adapter|cable|cord|power\s*bank|mount|holder|grip|tripod|gimbal|earbuds?|airpods?|headphones?|headset|speaker|watch|stylus|pen|sim\s*card|sd\s*card|cooler|fan|cleaning\s*kit)\b/i;

const LAPTOP_ACCESSORY_EXCLUSION_PATTERN =
  /\b(sleeve|case|cover|bag|backpack|folio|charger|adapter|power\s*brick|cable|cord|hub|dock|docking\s*station|stand|riser|cooling\s*pad|cooler|protector|screen\s*film|keyboard\s*cover|keyboard|mouse|trackpad|webcam|headset|skin|decal|stylus|ssd|ram|memory\s*module|flash\s*drive|usb\s*drive|cleaning\s*kit)\b/i;

const LAPTOP_NAME_PATTERN =
  /\b(macbook(?:\s*(?:pro|air|neo))?|laptop|notebook|ultrabook|chromebook|thinkpad|ideapad|legion\s*(?:5|7|9|pro|slim)|zenbook|vivobook|rog\s*(?:zephyrus|strix|flow)|spectre\s*x360|envy\s*x360|elitebook|probook|pavilion\s*\d+|xps\s*(?:13|14|15|16|17)|inspiron|latitude|surface\s*(?:laptop|book)|lg\s*gram|blade\s*(?:14|15|16|18)|galaxy\s*book)\b|ماك\s*بوك|لابتوب|حاسوب\s*محمول/i;

export interface ArDeskBackdropPreset {
  id: ArDeskSurfaceId;
  labelEn: string;
  labelAr: string;
  shortLabelEn: string;
  shortLabelAr: string;
  surfaceDescriptionEn: string;
  surfaceDescriptionAr: string;
  gridAccentHex: string;
  supportsCamera: boolean;
}

export const AR_DESK_BACKDROP_PRESETS: readonly ArDeskBackdropPreset[] = [
  {
    id: 'camera',
    labelEn: 'Live Desk Camera',
    labelAr: 'كاميرا المكتب المباشرة',
    shortLabelEn: 'Camera',
    shortLabelAr: 'كاميرا',
    surfaceDescriptionEn: 'Point your rear camera at a desk or flat table.',
    surfaceDescriptionAr: 'وجّه الكاميرا الخلفية نحو مكتبك أو سطح مستوٍ.',
    gridAccentHex: '#38BDF8',
    supportsCamera: true,
  },
  {
    id: 'walnut-desk',
    labelEn: 'Warm Wood Desk',
    labelAr: 'مكتب خشب دافئ',
    shortLabelEn: 'Wood Desk',
    shortLabelAr: 'خشب دافئ',
    surfaceDescriptionEn: 'Calibrated warm walnut surface with 10 cm reference grid.',
    surfaceDescriptionAr: 'سطح خشبي دافئ معاير مع شبكة قياس كل 10 سم.',
    gridAccentHex: '#F59E0B',
    supportsCamera: false,
  },
  {
    id: 'studio-slate',
    labelEn: 'Studio Slate Desk',
    labelAr: 'مكتب استوديو داكن',
    shortLabelEn: 'Slate Desk',
    shortLabelAr: 'سطح داكن',
    surfaceDescriptionEn: 'Minimal matte slate desk with architectural scale markers.',
    surfaceDescriptionAr: 'سطح داكن مطفي مع علامات قياس دقيقة للمكتب.',
    gridAccentHex: '#38BDF8',
    supportsCamera: false,
  },
];

export interface ArLightingOption {
  id: StudioLightingMode;
  labelEn: string;
  labelAr: string;
}

export const AR_LIGHTING_OPTIONS: readonly ArLightingOption[] = [
  { id: 'daylight', labelEn: 'Daylight', labelAr: 'ضوء النهار' },
  { id: 'warm', labelEn: 'Warm Lamp', labelAr: 'إضاءة دافئة' },
  { id: 'cool', labelEn: 'Cool Desk', labelAr: 'إضاءة باردة' },
];

export interface ArDeskSpecSummary {
  deviceKind: ArRoomDeviceKind;
  screenInchesLabel: string;
  widthCm: number;
  depthCm: number;
  heightCm: number;
  dimensionsLabel: string;
  footprintAreaCm2: number;
  deskFitLabel: string;
  deskFitNote: string;
  scaleGuidanceLabel: string;
}

export interface ArRoomProductRef {
  id?: string;
  name?: string;
  nameAr?: string;
  brand?: string;
  category?: string;
  subcategory?: string;
  isPublished?: boolean;
  specifications?: Product['specifications'];
}

function isLaptopCategoryMatch(
  product: Pick<ArRoomProductRef, 'category'>,
  categories?: readonly Category[]
): boolean {
  const catLower = (product.category || '').trim().toLowerCase();
  if (!catLower) return false;
  if (
    catLower === 'laptops' ||
    catLower === 'macbooks' ||
    catLower === 'notebooks' ||
    catLower === 'computers' ||
    catLower === 'laptop' ||
    catLower === 'macbook' ||
    catLower === 'لابتوب' ||
    catLower === 'أجهزة لابتوب'
  ) {
    return true;
  }

  if (Array.isArray(categories)) {
    return categories.some((c) => {
      const slug = (c.slug || '').trim().toLowerCase();
      const id = (c.id || '').trim().toLowerCase();
      const isLaptopCat =
        slug === 'laptops' ||
        slug === 'macbooks' ||
        slug === 'notebooks' ||
        id === 'cat-laptops' ||
        id === 'cat-macbooks';
      if (!isLaptopCat) return false;
      return (
        catLower === (c.name || '').trim().toLowerCase() ||
        catLower === (c.nameAr || '').trim().toLowerCase() ||
        catLower === slug
      );
    });
  }

  return false;
}

/**
 * Returns true when a product is a published smartphone or laptop suitable for
 * interactive AR desk/room preview. Strictly excludes accessories such as cases,
 * sleeves, cables, chargers, mounts, hubs, grips, earbuds, and protectors.
 */
export function isEligibleForArRoomPreview(
  product: ArRoomProductRef | null | undefined,
  categories?: readonly Category[]
): boolean {
  if (!product || product.isPublished === false) return false;

  const nameText = `${product.name || ''} ${product.subcategory || ''}`;

  // Check smartphone eligibility first
  if (isMobilePhoneProduct(product as Pick<Product, 'category' | 'isPublished'>, categories)) {
    if (PHONE_ACCESSORY_EXCLUSION_PATTERN.test(product.name || '')) {
      return false;
    }
    return true;
  }

  // Check laptop / MacBook eligibility
  if (LAPTOP_ACCESSORY_EXCLUSION_PATTERN.test(product.name || '')) {
    return false;
  }

  if (isMacbookProduct(product as Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'isPublished'>, categories)) {
    return true;
  }

  if (isLaptopCategoryMatch(product, categories)) {
    return true;
  }

  return LAPTOP_NAME_PATTERN.test(nameText);
}

/**
 * Resolves the hardware 3D geometry kind used in the AR room stage.
 */
export function resolveArRoomDeviceKind(
  product: ArRoomProductRef | null | undefined,
  categories?: readonly Category[]
): ArRoomDeviceKind {
  if (!product) return 'smartphone';

  if (isMobilePhoneProduct(product as Pick<Product, 'category' | 'isPublished'>, categories)) {
    return 'smartphone';
  }

  if (
    isMacbookProduct(product as Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'isPublished'>, categories) ||
    isLaptopCategoryMatch(product, categories) ||
    LAPTOP_NAME_PATTERN.test(`${product.name || ''} ${product.subcategory || ''}`)
  ) {
    return 'macbook';
  }

  return 'smartphone';
}

/**
 * Resolves the Three.js hardware builder model key for the AR room preview stage.
 */
export function resolveArRoomModelKey(
  product: ArRoomProductRef | null | undefined,
  categories?: readonly Category[]
): HardwareModelKey {
  return resolveArRoomDeviceKind(product, categories) === 'macbook'
    ? 'macbook-pro'
    : 'titanium-slate';
}

export function clampArPlacementScale(scale: number): number {
  if (!Number.isFinite(scale)) return AR_DEFAULT_SCALE;
  const clamped = Math.min(AR_MAX_SCALE, Math.max(AR_MIN_SCALE, scale));
  return Math.round(clamped * 100) / 100;
}

export function stepArPlacementScale(
  currentScale: number,
  direction: 'up' | 'down' | 'reset'
): number {
  if (direction === 'reset') return AR_DEFAULT_SCALE;
  const delta = direction === 'up' ? AR_SCALE_STEP : -AR_SCALE_STEP;
  return clampArPlacementScale(currentScale + delta);
}

export function resolveArCameraDistanceForScale(
  deviceKind: ArRoomDeviceKind,
  scale: number
): number {
  const safeScale = clampArPlacementScale(scale);
  const base =
    deviceKind === 'macbook'
      ? AR_LAPTOP_BASE_DISTANCE
      : AR_SMARTPHONE_BASE_DISTANCE;
  const rawDistance = base / safeScale;
  return Math.round(Math.min(9.2, Math.max(2.9, rawDistance)) * 100) / 100;
}

export function formatArScaleBadge(scale: number): string {
  const safe = clampArPlacementScale(scale);
  return `${safe.toFixed(1)}×`;
}

export function clampArAmbientIntensity(value: number): number {
  if (!Number.isFinite(value)) return AR_AMBIENT_DEFAULT;
  const clamped = Math.min(AR_AMBIENT_MAX, Math.max(AR_AMBIENT_MIN, value));
  return Math.round(clamped * 100) / 100;
}

export function clampArShadowIntensity(value: number): number {
  if (!Number.isFinite(value)) return AR_SHADOW_DEFAULT;
  const clamped = Math.min(AR_SHADOW_MAX, Math.max(AR_SHADOW_MIN, value));
  return Math.round(clamped * 100) / 100;
}

export function formatArPercentReadout(value: number): string {
  if (!Number.isFinite(value)) return '0%';
  return `${Math.round(value * 100)}%`;
}

/**
 * Produces a non-mutated copy of the base studio lighting preset adjusted by the
 * user's ambient light intensity and desk shadow contrast controls.
 */
export function buildAdjustedArLightingPreset(
  basePreset: StudioLightingPreset,
  ambientIntensity: number,
  shadowIntensity: number
): StudioLightingPreset {
  const ambient = clampArAmbientIntensity(ambientIntensity);
  const shadow = clampArShadowIntensity(shadowIntensity);

  // Higher shadow intensity deepens key-to-fill contrast so edges read more clearly on a desk.
  const fillContrastFactor = 1.18 - shadow * 0.42;
  const keyContrastFactor = 0.92 + shadow * 0.16;
  const exposureFactor = 0.68 + ambient * 0.34;
  const envFactor = 0.3 + ambient * 0.7;

  return {
    ...basePreset,
    id: `${basePreset.id}-a${Math.round(ambient * 100)}-s${Math.round(shadow * 100)}`,
    keyIntensity: Math.round(basePreset.keyIntensity * (0.55 + ambient * 0.45) * keyContrastFactor * 100) / 100,
    fillIntensity: Math.round(basePreset.fillIntensity * ambient * fillContrastFactor * 100) / 100,
    rimIntensity: Math.round(basePreset.rimIntensity * (0.65 + ambient * 0.35) * 100) / 100,
    topSoftboxIntensity: Math.round(basePreset.topSoftboxIntensity * (0.45 + ambient * 0.55) * 100) / 100,
    sideSoftboxIntensity: Math.round(basePreset.sideSoftboxIntensity * (0.45 + ambient * 0.55) * 100) / 100,
    envIntensity: Math.round(basePreset.envIntensity * envFactor * 100) / 100,
    exposure: Math.round(basePreset.exposure * exposureFactor * 100) / 100,
  };
}

export interface ArDeskShadowOverlayStyle {
  opacity: number;
  widthPercent: number;
  heightPx: number;
  blurPx: number;
  offsetYPx: number;
  backdropBrightness: number;
}

/**
 * Calculates grounded contact shadow CSS geometry and matching desk surface
 * brightness so the virtual device feels anchored under the selected room lighting.
 */
export function computeArShadowOverlayStyle(params: {
  shadowIntensity: number;
  ambientIntensity: number;
  deviceKind: ArRoomDeviceKind;
  deskScale: number;
}): ArDeskShadowOverlayStyle {
  const shadow = clampArShadowIntensity(params.shadowIntensity);
  const ambient = clampArAmbientIntensity(params.ambientIntensity);
  const scale = clampArPlacementScale(params.deskScale);
  const isLaptop = params.deviceKind === 'macbook';

  const baseWidth = isLaptop ? 56 : 30;
  const baseHeight = isLaptop ? 54 : 34;

  // Stronger directional ambient light slightly tightens & grounds the shadow opacity.
  const opacity = Math.round(
    Math.min(0.92, Math.max(0, shadow * (0.72 + Math.min(0.3, ambient * 0.18)))) * 100
  ) / 100;
  const widthPercent = Math.round(Math.min(82, baseWidth * (0.72 + scale * 0.3)) * 10) / 10;
  const heightPx = Math.round(baseHeight * (0.75 + scale * 0.28) * (1.15 - shadow * 0.22));
  const blurPx = Math.round(14 + (1 - shadow) * 18);
  const offsetYPx = Math.round((isLaptop ? 4 : 2) + (1 - shadow) * 6);
  const backdropBrightness = Math.round(Math.min(1.28, Math.max(0.52, 0.58 + ambient * 0.42)) * 100) / 100;

  return {
    opacity,
    widthPercent,
    heightPx,
    blurPx,
    offsetYPx,
    backdropBrightness,
  };
}

function extractScreenInches(product: ArRoomProductRef, deviceKind: ArRoomDeviceKind): number {
  const specsText = Array.isArray(product.specifications)
    ? product.specifications
        .filter((s) => /display|screen|size/i.test(`${s.group || ''} ${s.label || ''}`))
        .map((s) => s.value || '')
        .join(' ')
    : '';
  const combined = `${product.name || ''} ${specsText}`;

  const match = combined.match(/\b(\d{1,2}(?:\.\d{1,2})?)\s*(?:"|″|-?\s*in(?:ch(?:es)?)?\b)/i);
  if (match) {
    const parsed = Number(match[1]);
    if (deviceKind === 'macbook' && parsed >= 11 && parsed <= 18.5) {
      return parsed;
    }
    if (deviceKind === 'smartphone' && parsed >= 4.5 && parsed <= 8.2) {
      return parsed;
    }
  }

  return deviceKind === 'macbook' ? 14.2 : 6.7;
}

/**
 * Estimates realistic desk footprint dimensions for placing a smartphone or laptop
 * on a home/office desk in Lebanon, with bilingual guidance copy.
 */
export function buildArDeskSpecSummary(
  product: ArRoomProductRef,
  deviceKind: ArRoomDeviceKind,
  lang: Language
): ArDeskSpecSummary {
  const inches = extractScreenInches(product, deviceKind);
  const isAr = lang === 'ar';

  let widthCm: number;
  let depthCm: number;
  let heightCm: number;

  if (deviceKind === 'macbook') {
    if (inches >= 16) {
      widthCm = 35.6;
      depthCm = 24.8;
      heightCm = 1.68;
    } else if (inches >= 15) {
      widthCm = 34.0;
      depthCm = 23.8;
      heightCm = 1.15;
    } else if (inches >= 13.8) {
      widthCm = 31.3;
      depthCm = 22.1;
      heightCm = 1.55;
    } else {
      widthCm = 30.4;
      depthCm = 21.5;
      heightCm = 1.13;
    }
  } else {
    if (inches >= 6.8) {
      widthCm = 7.8;
      depthCm = 16.3;
      heightCm = 0.83;
    } else if (inches >= 6.5) {
      widthCm = 7.5;
      depthCm = 15.9;
      heightCm = 0.81;
    } else {
      widthCm = 7.1;
      depthCm = 14.9;
      heightCm = 0.79;
    }
  }

  const footprintAreaCm2 = Math.round(widthCm * depthCm);
  const screenInchesLabel = `${inches}"`;
  const dimensionsLabel =
    deviceKind === 'macbook'
      ? `${widthCm.toFixed(1)} × ${depthCm.toFixed(1)} × ${heightCm.toFixed(2)} cm`
      : `${widthCm.toFixed(1)} × ${depthCm.toFixed(1)} × ${heightCm.toFixed(2)} cm`;

  if (deviceKind === 'macbook') {
    const isLarge = inches >= 15;
    return {
      deviceKind,
      screenInchesLabel,
      widthCm,
      depthCm,
      heightCm,
      dimensionsLabel,
      footprintAreaCm2,
      deskFitLabel: isAr
        ? isLarge
          ? 'مناسب لمكتب متوسط أو كبير'
          : 'مناسب لأي مكتب أو مقهى'
        : isLarge
        ? 'Best for 90 cm+ desks'
        : 'Fits compact desks easily',
      deskFitNote: isAr
        ? `المساحة التقريبية على المكتب ${widthCm.toFixed(1)} × ${depthCm.toFixed(1)} سم (شاشة ${screenInchesLabel}).`
        : `Estimated open desk footprint: ${widthCm.toFixed(1)} × ${depthCm.toFixed(1)} cm (${screenInchesLabel} display).`,
      scaleGuidanceLabel: isAr
        ? 'اضبط المقياس على 1.0× للمعاينة الواقعية على مكتبك'
        : 'Keep scale at 1.0× for true-to-life desk proportion',
    };
  }

  return {
    deviceKind,
    screenInchesLabel,
    widthCm,
    depthCm,
    heightCm,
    dimensionsLabel,
    footprintAreaCm2,
    deskFitLabel: isAr ? 'حجم مريح بجانب لوحة المفاتيح أو الشاحن' : 'Easy fit beside keyboard or stand',
    deskFitNote: isAr
      ? `الأبعاد التقريبية: ${widthCm.toFixed(1)} × ${depthCm.toFixed(1)} سم (شاشة ${screenInchesLabel}).`
      : `Estimated footprint: ${widthCm.toFixed(1)} × ${depthCm.toFixed(1)} cm (${screenInchesLabel} display).`,
    scaleGuidanceLabel: isAr
      ? 'اسحب للتدوير وشاهد الجهاز على المكتب بمقياس 1.0×'
      : 'Drag to orbit and compare footprint at 1.0× desk scale',
  };
}

function normalizeWhatsAppPhone(raw?: string): string {
  const digits = (raw || '').replace(/[^\d]/g, '');
  if (!digits) return '96170773067';
  if (digits.startsWith('961')) return digits;
  if (digits.startsWith('0')) return `961${digits.slice(1)}`;
  return `961${digits}`;
}

export function buildArWhatsAppInquiryUrl(params: {
  productName: string;
  colorName?: string;
  unitPrice?: number;
  deviceKind: ArRoomDeviceKind;
  lang: Language;
  whatsappNumber?: string;
  storeName?: string;
}): string {
  const phone = normalizeWhatsAppPhone(params.whatsappNumber);
  const store = (params.storeName || 'ON ALAA STORE').trim();
  const colorPart = params.colorName ? ` (${params.colorName})` : '';
  const pricePart =
    typeof params.unitPrice === 'number' && params.unitPrice > 0
      ? ` - $${params.unitPrice.toLocaleString('en-US')}`
      : '';
  const kindLabelAr = params.deviceKind === 'macbook' ? 'اللابتوب' : 'الهاتف';
  const kindLabelEn = params.deviceKind === 'macbook' ? 'laptop' : 'smartphone';

  const message =
    params.lang === 'ar'
      ? `مرحباً ${store}! جربت معاينة الواقع المعزز (AR) على مكتبي لهذا ${kindLabelAr}: ${params.productName}${colorPart}${pricePart}. هل متوفر للتوصيل في لبنان؟`
      : `Hello ${store}! I previewed this ${kindLabelEn} in AR on my desk: ${params.productName}${colorPart}${pricePart}. Is it available for delivery in Lebanon?`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function getArRoomCopy(lang: Language) {
  const isAr = lang === 'ar';
  return {
    cardButtonLabel: isAr ? 'AR مكتب' : 'AR Desk',
    cardButtonTitle: isAr
      ? 'معاينة الواقع المعزز (AR) على مكتبك'
      : 'Preview in AR on your desk',
    modalKicker: isAr ? 'معاينة الواقع المعزز للمكتب' : 'AR Desk Preview',
    closeAria: isAr ? 'إغلاق معاينة الواقع المعزز' : 'Close AR room preview',
    liveCameraActive: isAr ? 'الكاميرا المباشرة نشطة' : 'Live Desk Camera Active',
    cameraFallbackNotice: isAr
      ? 'تعذّر تشغيل الكاميرا — تم التبديل إلى مكتب الاستوديو المعاير.'
      : 'Camera unavailable on this device — switched to the calibrated studio desk.',
    cameraDeniedNotice: isAr
      ? 'لم يتم منح إذن الكاميرا — يمكنك المتابعة في وضع المكتب المعاير.'
      : 'Camera permission was declined — continue previewing on the calibrated desk.',
    cameraLoading: isAr ? 'جاري تشغيل الكاميرا...' : 'Starting desk camera...',
    deskScaleLabel: isAr ? 'حجم المكتب' : 'Desk Scale',
    resetScaleLabel: isAr ? '1:1' : '1:1',
    surfaceLabel: isAr ? 'السطح' : 'Surface',
    lightingLabel: isAr ? 'الإضاءة' : 'Lighting',
    finishLabel: isAr ? 'اللون والتشطيب' : 'Finish',
    autoRotateOn: isAr ? 'إيقاف الدوران' : 'Pause Spin',
    autoRotateOff: isAr ? 'تدوير 360°' : 'Spin 360°',
    hideControls: isAr ? 'إخفاء الأدوات' : 'Hide Controls',
    showControls: isAr ? 'أدوات المكتب' : 'Desk Controls',
    snapshotBtn: isAr ? 'التقاط صورة' : 'Desk Snapshot',
    snapshotReady: isAr ? 'تم حفظ صورة المعاينة' : 'AR desk snapshot ready',
    downloadSnapshot: isAr ? 'تنزيل PNG' : 'Download PNG',
    nativeArBtn: isAr ? 'فتح AR الأصلي' : 'Open Native AR',
    nativeArExporting: isAr ? 'جاري تحضير USDZ...' : 'Preparing USDZ...',
    nativeArReadyIos: isAr ? 'جاهز لـ Apple AR Quick Look' : 'Ready for Apple AR Quick Look',
    nativeArDownloaded: isAr
      ? 'تم تنزيل ملف .USDZ للعرض على أجهزة AR أو تابع المعاينة هنا.'
      : 'Downloaded .USDZ for mobile AR Quick Look — or continue previewing here.',
    nativeArUnavailable: isAr
      ? 'تعذّر تصدير ملف AR حالياً — يمكنك الاستمرار في معاينة المكتب المباشرة.'
      : 'AR export unavailable right now — continue in interactive Desk Preview.',
    addToCart: isAr ? 'أضف إلى السلة' : 'Add to Cart',
    addedToCart: isAr ? 'تمت الإضافة' : 'Added',
    outOfStock: isAr ? 'نفذت الكمية' : 'Out of Stock',
    viewDetails: isAr ? 'التفاصيل' : 'Details',
    whatsappCta: isAr ? 'اسأل عبر واتساب (لبنان)' : 'WhatsApp · Lebanon Delivery',
    lebanonDeliveryHint: isAr
      ? 'توصيل سريع إلى كافة المناطق اللبنانية والدفع عند الاستلام'
      : 'Fast delivery across Lebanon · Cash on delivery available',
    dragHint: isAr ? 'اسحب لتدوير الجهاز على المكتب' : 'Drag to rotate on your desk',
    ambientLightLabel: isAr ? 'الإضاءة المحيطية' : 'Ambient Light',
    ambientLightAria: isAr ? 'التحكم بشدة الإضاءة المحيطية' : 'Adjust ambient lighting intensity',
    shadowLabel: isAr ? 'ظل المكتب' : 'Desk Shadow',
    shadowAria: isAr ? 'التحكم بشدة ظل الجهاز على المكتب' : 'Adjust desk shadow intensity',
    resetLightShadowLabel: isAr ? 'إعادة الضبط' : 'Reset Light',
  };
}
