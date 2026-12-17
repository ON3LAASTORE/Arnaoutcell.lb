import type { Category, Product } from '../types';
import { isMobilePhoneProduct } from './mobilePhoneShowcase';

export type SmartphonePreviewMode = 'photos' | '3d';

export type Smartphone3dPresetId =
  | 'three-quarter'
  | 'front'
  | 'back-cameras'
  | 'side-frame'
  | 'exploded';

export interface Smartphone3dCameraPreset {
  id: Smartphone3dPresetId;
  labelEn: string;
  labelAr: string;
  azimuth: number;
  elevation: number;
  distance: number;
  explodeAmount: number;
}

export const SMARTPHONE_3D_MIN_ZOOM_DISTANCE = 3.25;
export const SMARTPHONE_3D_MAX_ZOOM_DISTANCE = 6.5;
export const SMARTPHONE_3D_ZOOM_STEP = 0.45;

export const SMARTPHONE_3D_PRESETS: readonly Smartphone3dCameraPreset[] = [
  {
    id: 'three-quarter',
    labelEn: '3/4 Studio',
    labelAr: 'زاوية 3/4',
    azimuth: 0.44,
    elevation: 0.16,
    distance: 4.95,
    explodeAmount: 0,
  },
  {
    id: 'front',
    labelEn: 'Front OLED',
    labelAr: 'الشاشة الأمامية',
    azimuth: 0,
    elevation: 0.04,
    distance: 4.75,
    explodeAmount: 0,
  },
  {
    id: 'back-cameras',
    labelEn: 'Cameras',
    labelAr: 'الكاميرات',
    azimuth: 2.74,
    elevation: 0.14,
    distance: 4.7,
    explodeAmount: 0,
  },
  {
    id: 'side-frame',
    labelEn: 'Side Frame',
    labelAr: 'الإطار الجانبي',
    azimuth: 1.52,
    elevation: 0.08,
    distance: 4.55,
    explodeAmount: 0,
  },
  {
    id: 'exploded',
    labelEn: 'Layers',
    labelAr: 'الطبقات',
    azimuth: 0.72,
    elevation: 0.3,
    distance: 5.55,
    explodeAmount: 0.72,
  },
] as const;

const FLAGSHIP_SUBCATEGORY_PATTERN = /\b(flagship|ultra|pro\s*max|foldable)\b|رائدة|فلاجشيب/i;
const EXCLUDED_NON_FLAGSHIP_SUBCATEGORY_PATTERN = /\b(rugged|budget|entry|feature|basic|refurbished)\b/i;
const FLAGSHIP_MODEL_NAME_PATTERN =
  /\b(iphone\s*\d{2,}\s*(?:pro(?:\s*max)?|air)|galaxy\s*s\d{2,}(?:\s*(?:plus|\+|ultra|edge))?|galaxy\s*z\s*(?:fold|flip)\s*\d*|find\s*x\d+(?:\s*(?:pro|ultra))?|reno\s*\d{2,}\s*pro(?:\s*(?:\+|plus|5g))?|reno\s*16\s*series|pixel\s*\d+\s*pro(?:\s*(?:xl|fold))?|xiaomi\s*\d{2,}\s*(?:pro|ultra)|honor\s*magic\s*\d*\s*(?:pro|ultimate|vsr)|oneplus\s*(?:1[2-9]|open)|pura\s*\d+|mate\s*\d+\s*pro)\b/i;
const ACCESSORY_NAME_EXCLUSION_PATTERN =
  /\b(case|cover|screen\s*protector|tempered\s*glass|glass|charger|cable|adapter|mount|holder|stand|sleeve|bag|pouch|film|lens\s*protector|power\s*bank|earbuds|watch\s*band)\b/i;

/**
 * Determines whether a catalog product qualifies as a Flagship Smartphone eligible
 * for the dedicated interactive 3D model preview toggle on the Product Detail Page.
 */
export function isFlagshipSmartphoneProduct(
  product: Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'price' | 'isPublished'> | null | undefined,
  categories?: readonly Category[]
): boolean {
  if (!product || !isMobilePhoneProduct(product, categories)) {
    return false;
  }

  const nameText = `${product.name || ''} ${product.brand || ''}`.trim();
  if (ACCESSORY_NAME_EXCLUSION_PATTERN.test(nameText)) {
    return false;
  }

  const subcat = (product.subcategory || '').trim();
  if (FLAGSHIP_SUBCATEGORY_PATTERN.test(subcat)) {
    return true;
  }

  if (subcat && EXCLUDED_NON_FLAGSHIP_SUBCATEGORY_PATTERN.test(subcat)) {
    return false;
  }

  // Fallback for admin-created flagship phones whose subcategory may be generic "Smartphones" or omitted
  if (FLAGSHIP_MODEL_NAME_PATTERN.test(product.name || '')) {
    return true;
  }

  return false;
}

export function getSmartphone3dPresetById(
  presetId: Smartphone3dPresetId
): Smartphone3dCameraPreset {
  return (
    SMARTPHONE_3D_PRESETS.find((preset) => preset.id === presetId) || SMARTPHONE_3D_PRESETS[0]
  );
}

export function clampSmartphone3dZoomDistance(distance: number): number {
  if (!Number.isFinite(distance)) {
    return SMARTPHONE_3D_PRESETS[0].distance;
  }
  return Math.min(
    SMARTPHONE_3D_MAX_ZOOM_DISTANCE,
    Math.max(SMARTPHONE_3D_MIN_ZOOM_DISTANCE, Math.round(distance * 100) / 100)
  );
}

export function stepSmartphone3dZoom(
  currentDistance: number,
  direction: 'in' | 'out'
): number {
  const delta = direction === 'in' ? -SMARTPHONE_3D_ZOOM_STEP : SMARTPHONE_3D_ZOOM_STEP;
  return clampSmartphone3dZoomDistance(currentDistance + delta);
}

export function shouldEnableSmartphone3dToggle(params: {
  mode: 'modal' | 'page';
  product:
    | Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'price' | 'isPublished'>
    | null
    | undefined;
  categories?: readonly Category[];
}): boolean {
  if (params.mode !== 'page') return false;
  return isFlagshipSmartphoneProduct(params.product, params.categories);
}

export type StudioLightingMode = 'warm' | 'cool' | 'daylight';

export interface StudioLightingPreset {
  id: string;
  labelEn: string;
  labelAr: string;
  swatchHex: string;
  keyColor: string;
  keyIntensity: number;
  fillSkyColor: string;
  fillGroundColor: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  topSoftboxColor: string;
  topSoftboxIntensity: number;
  sideSoftboxColor: string;
  sideSoftboxIntensity: number;
  envIntensity: number;
  exposure: number;
  stageGlowRgba: string;
  arAccentRgb: string;
}

export const DEFAULT_STUDIO_LIGHTING_MODE: StudioLightingMode = 'daylight';

export const STUDIO_LIGHTING_PRESETS: readonly (StudioLightingPreset & {
  id: StudioLightingMode;
})[] = [
  {
    id: 'warm',
    labelEn: 'Warm',
    labelAr: 'دافئ',
    swatchHex: '#F59E0B',
    keyColor: '#FFD6A5',
    keyIntensity: 2.55,
    fillSkyColor: '#FDE68A',
    fillGroundColor: '#1E1108',
    fillIntensity: 0.92,
    rimColor: '#F59E0B',
    rimIntensity: 1.85,
    topSoftboxColor: '#FFE8CC',
    topSoftboxIntensity: 2.1,
    sideSoftboxColor: '#FFD099',
    sideSoftboxIntensity: 1.65,
    envIntensity: 0.85,
    exposure: 1.06,
    stageGlowRgba: 'rgba(245, 158, 11, 0.22)',
    arAccentRgb: '245, 158, 11',
  },
  {
    id: 'cool',
    labelEn: 'Cool',
    labelAr: 'بارد',
    swatchHex: '#38BDF8',
    keyColor: '#D6EBFF',
    keyIntensity: 2.45,
    fillSkyColor: '#93C5FD',
    fillGroundColor: '#050D1A',
    fillIntensity: 0.95,
    rimColor: '#38BDF8',
    rimIntensity: 1.95,
    topSoftboxColor: '#CFE8FF',
    topSoftboxIntensity: 2.2,
    sideSoftboxColor: '#BAE6FD',
    sideSoftboxIntensity: 1.55,
    envIntensity: 0.96,
    exposure: 1.08,
    stageGlowRgba: 'rgba(56, 189, 248, 0.24)',
    arAccentRgb: '56, 189, 248',
  },
  {
    id: 'daylight',
    labelEn: 'Studio Daylight',
    labelAr: 'نهار استوديو',
    swatchHex: '#F8FAFC',
    keyColor: '#FFFBF5',
    keyIntensity: 2.45,
    fillSkyColor: '#E2E8F0',
    fillGroundColor: '#0B1120',
    fillIntensity: 0.92,
    rimColor: '#CBD5E1',
    rimIntensity: 1.45,
    topSoftboxColor: '#F8FAFC',
    topSoftboxIntensity: 2.25,
    sideSoftboxColor: '#F1F5F9',
    sideSoftboxIntensity: 1.45,
    envIntensity: 0.96,
    exposure: 1.1,
    stageGlowRgba: 'rgba(148, 163, 184, 0.16)',
    arAccentRgb: '0, 112, 243',
  },
] as const;

export function getStudioLightingPreset(
  mode?: StudioLightingMode | string | null
): StudioLightingPreset {
  return (
    STUDIO_LIGHTING_PRESETS.find((preset) => preset.id === mode) ||
    STUDIO_LIGHTING_PRESETS.find((preset) => preset.id === DEFAULT_STUDIO_LIGHTING_MODE) ||
    STUDIO_LIGHTING_PRESETS[0]
  );
}

export type StudioMaterialFinishMode = 'matte-ceramic' | 'mirror-titanium' | 'brushed-carbon';

export interface StudioMaterialFinishPreset {
  id: StudioMaterialFinishMode;
  labelEn: string;
  labelAr: string;
  swatchHex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  anisotropy: number;
  backMetalness: number;
  backRoughness: number;
  backClearcoat: number;
  backClearcoatRoughness: number;
  machinedMetalHex?: string;
  machinedMetalness: number;
  machinedRoughness: number;
  machinedClearcoat: number;
  tintHex?: string;
  tintMixRatio: number;
  materialNoteEn: string;
  materialNoteAr: string;
}

export const DEFAULT_STUDIO_MATERIAL_FINISH_MODE: StudioMaterialFinishMode = 'mirror-titanium';

export const STUDIO_MATERIAL_FINISH_PRESETS: readonly StudioMaterialFinishPreset[] = [
  {
    id: 'matte-ceramic',
    labelEn: 'Matte Ceramic',
    labelAr: 'سيراميك مطفي',
    swatchHex: '#CBD5E1',
    metalness: 0.08,
    roughness: 0.68,
    clearcoat: 0.14,
    clearcoatRoughness: 0.56,
    envMapIntensity: 0.72,
    anisotropy: 0,
    backMetalness: 0.06,
    backRoughness: 0.64,
    backClearcoat: 0.16,
    backClearcoatRoughness: 0.52,
    machinedMetalHex: '#C4CBD6',
    machinedMetalness: 0.36,
    machinedRoughness: 0.46,
    machinedClearcoat: 0.15,
    tintHex: '#E5E9F0',
    tintMixRatio: 0.22,
    materialNoteEn: 'Micro-blasted Satin Matte Ceramic Chassis',
    materialNoteAr: 'هيكل سيراميك مطفي بملمس ناعم مضاد للانعكاس',
  },
  {
    id: 'mirror-titanium',
    labelEn: 'Mirror Titanium',
    labelAr: 'تيتانيوم مرآتي',
    swatchHex: '#E2E8F0',
    metalness: 0.98,
    roughness: 0.07,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.65,
    anisotropy: 0.25,
    backMetalness: 0.84,
    backRoughness: 0.1,
    backClearcoat: 1.0,
    backClearcoatRoughness: 0.05,
    machinedMetalHex: '#E2E8F0',
    machinedMetalness: 0.98,
    machinedRoughness: 0.07,
    machinedClearcoat: 0.95,
    tintMixRatio: 0,
    materialNoteEn: 'High-Gloss PVD Mirror Titanium Polish',
    materialNoteAr: 'تشطيب تيتانيوم مرآتي مصقول بالبخار فائق اللمعان',
  },
  {
    id: 'brushed-carbon',
    labelEn: 'Brushed Carbon',
    labelAr: 'كاربون مصقول',
    swatchHex: '#334155',
    metalness: 0.62,
    roughness: 0.36,
    clearcoat: 0.52,
    clearcoatRoughness: 0.26,
    envMapIntensity: 1.15,
    anisotropy: 0.9,
    backMetalness: 0.44,
    backRoughness: 0.34,
    backClearcoat: 0.58,
    backClearcoatRoughness: 0.24,
    machinedMetalHex: '#475569',
    machinedMetalness: 0.82,
    machinedRoughness: 0.28,
    machinedClearcoat: 0.35,
    tintHex: '#252B36',
    tintMixRatio: 0.68,
    materialNoteEn: 'Aerospace Twill Brushed Carbon Composite',
    materialNoteAr: 'ألياف كاربون مصقولة بنسيج مائل عالي المتانة',
  },
] as const;

export function getStudioMaterialFinishPreset(
  mode?: StudioMaterialFinishMode | string | null
): StudioMaterialFinishPreset {
  return (
    STUDIO_MATERIAL_FINISH_PRESETS.find((preset) => preset.id === mode) ||
    STUDIO_MATERIAL_FINISH_PRESETS.find(
      (preset) => preset.id === DEFAULT_STUDIO_MATERIAL_FINISH_MODE
    ) ||
    STUDIO_MATERIAL_FINISH_PRESETS[0]
  );
}

export function blendHexColors(baseHex: string, targetHex: string, ratio: number): string {
  const clamped = Math.max(0, Math.min(1, ratio));
  if (clamped <= 0) return baseHex;
  const cleanBase = baseHex.replace('#', '');
  const cleanTarget = targetHex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleanBase) || !/^[0-9a-fA-F]{6}$/.test(cleanTarget)) {
    return baseHex;
  }
  const br = parseInt(cleanBase.slice(0, 2), 16);
  const bg = parseInt(cleanBase.slice(2, 4), 16);
  const bb = parseInt(cleanBase.slice(4, 6), 16);
  const tr = parseInt(cleanTarget.slice(0, 2), 16);
  const tg = parseInt(cleanTarget.slice(2, 4), 16);
  const tb = parseInt(cleanTarget.slice(4, 6), 16);

  const rr = Math.round(br + (tr - br) * clamped)
    .toString(16)
    .padStart(2, '0');
  const rg = Math.round(bg + (tg - bg) * clamped)
    .toString(16)
    .padStart(2, '0');
  const rb = Math.round(bb + (tb - bb) * clamped)
    .toString(16)
    .padStart(2, '0');
  return `#${rr}${rg}${rb}`.toUpperCase();
}
