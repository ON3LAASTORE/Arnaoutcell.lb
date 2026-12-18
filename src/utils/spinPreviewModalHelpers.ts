import type { Category, Language, Product } from '../types';
import { isFlagshipSmartphoneProduct } from './smartphone3dPreviewHelpers';

export interface SpinAngleWaypoint {
  id: 'front' | 'three-quarter' | 'right' | 'back' | 'left';
  degrees: number;
  elevation: number;
  labelEn: string;
  labelAr: string;
}

export interface SpinSpeedOption {
  id: 'slow' | 'standard' | 'fast';
  labelEn: string;
  labelAr: string;
  speed: number;
}

export const SPIN_PREVIEW_MIN_DISTANCE = 3.4;
export const SPIN_PREVIEW_MAX_DISTANCE = 7.0;
export const SPIN_PREVIEW_DEFAULT_DISTANCE = 5.45;
export const SPIN_PREVIEW_ZOOM_STEP = 0.5;

export const SPIN_ANGLE_WAYPOINTS: readonly SpinAngleWaypoint[] = [
  {
    id: 'front',
    degrees: 0,
    elevation: 0.06,
    labelEn: '0° Front',
    labelAr: '0° أمامي',
  },
  {
    id: 'three-quarter',
    degrees: 45,
    elevation: 0.16,
    labelEn: '45° Studio',
    labelAr: '45° استوديو',
  },
  {
    id: 'right',
    degrees: 90,
    elevation: 0.08,
    labelEn: '90° Rail',
    labelAr: '90° جانبي',
  },
  {
    id: 'back',
    degrees: 180,
    elevation: 0.12,
    labelEn: '180° Cameras',
    labelAr: '180° الكاميرات',
  },
  {
    id: 'left',
    degrees: 270,
    elevation: 0.08,
    labelEn: '270° Frame',
    labelAr: '270° الإطار',
  },
] as const;

export const SPIN_SPEED_OPTIONS: readonly SpinSpeedOption[] = [
  {
    id: 'slow',
    labelEn: '0.5×',
    labelAr: '0.5×',
    speed: 0.55,
  },
  {
    id: 'standard',
    labelEn: '1×',
    labelAr: '1×',
    speed: 1.15,
  },
  {
    id: 'fast',
    labelEn: '2×',
    labelAr: '2×',
    speed: 2.15,
  },
] as const;

export function normalizeSpinDegrees(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  const wrapped = ((Math.round(degrees) % 360) + 360) % 360;
  return wrapped === 360 ? 0 : wrapped;
}

export function azimuthRadiansToDegrees(radians: number): number {
  if (!Number.isFinite(radians)) return 0;
  return normalizeSpinDegrees((radians * 180) / Math.PI);
}

export function degreesToAzimuthRadians(degrees: number): number {
  const norm = normalizeSpinDegrees(degrees);
  return (norm * Math.PI) / 180;
}

export function stepSpinDegrees(currentDegrees: number, deltaDegrees: number): number {
  return normalizeSpinDegrees(currentDegrees + deltaDegrees);
}

export function resolveSpinCardinalLabel(degrees: number, lang: Language): string {
  const deg = normalizeSpinDegrees(degrees);
  const isAr = lang === 'ar';

  if (deg <= 25 || deg >= 335) {
    return isAr ? 'الشاشة الأمامية' : 'Front OLED Display';
  }
  if (deg > 25 && deg < 70) {
    return isAr ? 'زاوية استوديو 3/4' : '3/4 Studio Angle';
  }
  if (deg >= 70 && deg <= 115) {
    return isAr ? 'الإطار الأيمن والأزرار' : 'Right Titanium Rail';
  }
  if (deg > 115 && deg < 155) {
    return isAr ? 'زاوية خلفية مائلة' : 'Rear 3/4 Profile';
  }
  if (deg >= 155 && deg <= 205) {
    return isAr ? 'الكاميرات والواجهة الخلفية' : 'Rear Camera Island';
  }
  if (deg > 205 && deg < 245) {
    return isAr ? 'حافة الكاميرات الجانبية' : 'Rear Left Contour';
  }
  if (deg >= 245 && deg <= 290) {
    return isAr ? 'الإطار الأيسر' : 'Left Titanium Rail';
  }
  return isAr ? 'زاوية أمامية مائلة' : 'Front 3/4 Contour';
}

export function formatSpinDegreeReadout(degrees: number): string {
  const deg = normalizeSpinDegrees(degrees);
  return `${String(deg).padStart(3, '0')}°`;
}

export function clampSpinZoomDistance(distance: number): number {
  if (!Number.isFinite(distance)) return SPIN_PREVIEW_DEFAULT_DISTANCE;
  return Math.min(
    SPIN_PREVIEW_MAX_DISTANCE,
    Math.max(SPIN_PREVIEW_MIN_DISTANCE, Math.round(distance * 100) / 100)
  );
}

export function stepSpinZoomDistance(
  currentDistance: number,
  direction: 'in' | 'out'
): number {
  const delta = direction === 'in' ? -SPIN_PREVIEW_ZOOM_STEP : SPIN_PREVIEW_ZOOM_STEP;
  return clampSpinZoomDistance(currentDistance + delta);
}

export function isEligibleForSpinPreviewModal(
  product: Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'price' | 'isPublished'> | null | undefined,
  categories?: readonly Category[]
): boolean {
  return isFlagshipSmartphoneProduct(product, categories);
}
