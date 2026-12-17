import type { Category, Product } from '../types';
import {
  extractPhoneBulletSpecs,
  getMobilePhoneProducts,
  resolvePhoneFinishVisual,
  type PhoneBulletSpec,
  type PhoneFinishVisual,
} from './mobilePhoneShowcase';
import {
  isFlagshipSmartphoneProduct,
  STUDIO_LIGHTING_PRESETS,
} from './smartphone3dPreviewHelpers';
import {
  TITANIUM_CHASSIS_COMPONENTS,
  type CameraAnglePresetId,
  type HardwareFinishPreset,
  type HardwareModelKey,
  type ScrollStoryChapter,
  type TitaniumChassisComponentSpec,
} from './studioShowcaseData';

export type ViewerDeviceCategoryFilter = 'all' | 'smartphones' | 'macbooks';
export type ViewerDeviceKind = 'smartphone' | 'macbook';

export interface ViewerDeviceBulletSpec {
  key: 'display' | 'camera' | 'battery' | 'storage' | 'processor' | 'ports';
  labelEn: string;
  labelAr: string;
  value: string;
}

export interface MacbookFinishSwatchOption {
  id: string;
  colorName: string;
  labelEn: string;
  labelAr: string;
  swatchHex: string;
  visual: PhoneFinishVisual;
  finishPreset: HardwareFinishPreset;
}

export interface DeviceCameraPreset {
  id: CameraAnglePresetId;
  labelEn: string;
  labelAr: string;
  azimuth: number;
  elevation: number;
  distance: number;
  explodeAmount: number;
}

const MACBOOK_NAME_OR_SUBCAT_PATTERN = /\b(macbook(?:\s*(?:pro|air|neo))?)\b|ماك\s*بوك/i;
const LAPTOP_ACCESSORY_EXCLUSION_PATTERN =
  /\b(sleeve|case|cover|bag|backpack|charger|adapter|cable|hub|dock|stand|protector|keyboard\s*cover|film)\b/i;

export function isMacbookProduct(
  product: Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'isPublished'> | null | undefined,
  categories?: readonly Category[]
): boolean {
  if (!product || product.isPublished === false) return false;
  const nameAndSubcat = `${product.name || ''} ${product.subcategory || ''}`;
  if (LAPTOP_ACCESSORY_EXCLUSION_PATTERN.test(product.name || '')) {
    return false;
  }

  const catLower = (product.category || '').trim().toLowerCase();
  const isLaptopCategory =
    catLower === 'laptops' ||
    catLower === 'macbooks' ||
    catLower === 'computers' ||
    (Array.isArray(categories) &&
      categories.some(
        (c) =>
          (c.slug === 'laptops' || c.id === 'cat-laptops') &&
          (catLower === (c.name || '').trim().toLowerCase() ||
            catLower === (c.nameAr || '').trim().toLowerCase())
      ));

  if (MACBOOK_NAME_OR_SUBCAT_PATTERN.test(nameAndSubcat)) {
    return true;
  }

  return isLaptopCategory && (product.brand || '').trim().toLowerCase() === 'apple';
}

export function resolveViewerDeviceKind(
  product: Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'isPublished'> | null | undefined,
  categories?: readonly Category[]
): ViewerDeviceKind {
  return isMacbookProduct(product, categories) ? 'macbook' : 'smartphone';
}

export function resolveViewerModelKey(
  product: Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'isPublished'> | null | undefined,
  categories?: readonly Category[]
): HardwareModelKey {
  return resolveViewerDeviceKind(product, categories) === 'macbook'
    ? 'macbook-pro'
    : 'titanium-slate';
}

/**
 * Returns live published Flagship Smartphones and MacBooks in curated priority order
 * for the standalone 3D Interactive Model Viewer tab.
 */
export function getStandalone3dViewerProducts(
  products: readonly Product[],
  categories?: readonly Category[],
  filter: ViewerDeviceCategoryFilter = 'all'
): Product[] {
  if (!Array.isArray(products) || products.length === 0) return [];

  const published = products.filter((p) => p && p.isPublished !== false);
  const phones = getMobilePhoneProducts(published, categories);
  const flagshipPhones = phones.filter((p) => isFlagshipSmartphoneProduct(p, categories));
  const selectedPhones = flagshipPhones.length > 0 ? flagshipPhones : phones;

  const macbooks = published.filter((p) => isMacbookProduct(p, categories));

  if (filter === 'smartphones') {
    return selectedPhones;
  }
  if (filter === 'macbooks') {
    return macbooks;
  }

  // 'all' interleaves flagship smartphones and flagship MacBooks with zero duplicates
  const seen = new Set<string>();
  const combined: Product[] = [];
  const primaryList = [...selectedPhones.slice(0, 2), ...macbooks, ...selectedPhones.slice(2)];
  for (const item of primaryList) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      combined.push(item);
    }
  }
  return combined;
}

export const MACBOOK_FINISH_SWATCHES: readonly MacbookFinishSwatchOption[] = [
  {
    id: 'space-black',
    colorName: 'Space Black',
    labelEn: 'Space Black',
    labelAr: 'أسود فضائي',
    swatchHex: '#1E232C',
    visual: {
      id: 'mac-finish-space-black',
      labelEn: 'Space Black',
      labelAr: 'أسود فضائي',
      bodyHex: '#1E232C',
      secondaryHex: '#0D1017',
      backHex: '#171B23',
      accentHex: '#38BDF8',
      emissiveHex: '#0284C7',
      metalness: 0.9,
      roughness: 0.24,
      clearcoat: 0.32,
      materialNoteEn: 'Anodized Space Black Aluminum Unibody',
      materialNoteAr: 'هيكل ألومنيوم أنودي أسود فضائي مقاوم للبصمات',
    },
    finishPreset: {
      id: 'mac-finish-space-black',
      labelEn: 'Space Black',
      labelAr: 'أسود فضائي',
      bodyHex: '#1E232C',
      secondaryHex: '#0D1017',
      accentHex: '#38BDF8',
      emissiveHex: '#0284C7',
      metalness: 0.9,
      roughness: 0.24,
      clearcoat: 0.32,
      materialNoteEn: 'Anodized Space Black Aluminum Unibody',
      materialNoteAr: 'هيكل ألومنيوم أنودي أسود فضائي مقاوم للبصمات',
    },
  },
  {
    id: 'silver',
    colorName: 'Silver',
    labelEn: 'Silver',
    labelAr: 'فضي',
    swatchHex: '#D6DCE5',
    visual: {
      id: 'mac-finish-silver',
      labelEn: 'Silver',
      labelAr: 'فضي',
      bodyHex: '#D6DCE5',
      secondaryHex: '#252B36',
      backHex: '#CBD2DC',
      accentHex: '#007AFF',
      emissiveHex: '#0284C7',
      metalness: 0.93,
      roughness: 0.19,
      clearcoat: 0.28,
      materialNoteEn: 'CNC Bead-Blasted Silver Aluminum Unibody',
      materialNoteAr: 'هيكل ألومنيوم فضي مصقول بتقنية CNC',
    },
    finishPreset: {
      id: 'mac-finish-silver',
      labelEn: 'Silver',
      labelAr: 'فضي',
      bodyHex: '#D6DCE5',
      secondaryHex: '#252B36',
      accentHex: '#007AFF',
      emissiveHex: '#0284C7',
      metalness: 0.93,
      roughness: 0.19,
      clearcoat: 0.28,
      materialNoteEn: 'CNC Bead-Blasted Silver Aluminum Unibody',
      materialNoteAr: 'هيكل ألومنيوم فضي مصقول بتقنية CNC',
    },
  },
  {
    id: 'midnight',
    colorName: 'Midnight',
    labelEn: 'Midnight',
    labelAr: 'منتصف الليل',
    swatchHex: '#18243D',
    visual: {
      id: 'mac-finish-midnight',
      labelEn: 'Midnight',
      labelAr: 'منتصف الليل',
      bodyHex: '#18243D',
      secondaryHex: '#0C1324',
      backHex: '#121C30',
      accentHex: '#60A5FA',
      emissiveHex: '#2563EB',
      metalness: 0.88,
      roughness: 0.23,
      clearcoat: 0.36,
      materialNoteEn: 'Anodized Deep Midnight Navy Aluminum',
      materialNoteAr: 'ألومنيوم أزرق ليلي عميق بطبقة حماية',
    },
    finishPreset: {
      id: 'mac-finish-midnight',
      labelEn: 'Midnight',
      labelAr: 'منتصف الليل',
      bodyHex: '#18243D',
      secondaryHex: '#0C1324',
      accentHex: '#60A5FA',
      emissiveHex: '#2563EB',
      metalness: 0.88,
      roughness: 0.23,
      clearcoat: 0.36,
      materialNoteEn: 'Anodized Deep Midnight Navy Aluminum',
      materialNoteAr: 'ألومنيوم أزرق ليلي عميق بطبقة حماية',
    },
  },
  {
    id: 'starlight',
    colorName: 'Starlight',
    labelEn: 'Starlight',
    labelAr: 'ضوء النجوم',
    swatchHex: '#E5DDD0',
    visual: {
      id: 'mac-finish-starlight',
      labelEn: 'Starlight',
      labelAr: 'ضوء النجوم',
      bodyHex: '#E5DDD0',
      secondaryHex: '#2C2722',
      backHex: '#D8CFC0',
      accentHex: '#F59E0B',
      emissiveHex: '#D97706',
      metalness: 0.9,
      roughness: 0.21,
      clearcoat: 0.34,
      materialNoteEn: 'Warm Champagne Starlight Anodized Alloy',
      materialNoteAr: 'سبيكة ألومنيوم ذهبية دافئة بلون ضوء النجوم',
    },
    finishPreset: {
      id: 'mac-finish-starlight',
      labelEn: 'Starlight',
      labelAr: 'ضوء النجوم',
      bodyHex: '#E5DDD0',
      secondaryHex: '#2C2722',
      accentHex: '#F59E0B',
      emissiveHex: '#D97706',
      metalness: 0.9,
      roughness: 0.21,
      clearcoat: 0.34,
      materialNoteEn: 'Warm Champagne Starlight Anodized Alloy',
      materialNoteAr: 'سبيكة ألومنيوم ذهبية دافئة بلون ضوء النجوم',
    },
  },
];

export function matchMacbookSwatchIdFromColorName(colorName?: string | null): string | null {
  const key = (colorName || '').trim().toLowerCase();
  if (!key) return null;
  if (/space\s*black|black/i.test(key)) return 'space-black';
  if (/silver/i.test(key)) return 'silver';
  if (/midnight|navy|blue/i.test(key)) return 'midnight';
  if (/starlight|gold|champagne|cream/i.test(key)) return 'starlight';
  if (/space\s*gray|space\s*grey|gray|grey/i.test(key)) return 'space-black';
  return null;
}

export function resolveMacbookFinishVisual(
  colorName: string,
  explicitHex?: string
): PhoneFinishVisual {
  const matchedId = matchMacbookSwatchIdFromColorName(colorName);
  const swatch = MACBOOK_FINISH_SWATCHES.find((s) => s.id === matchedId);
  if (swatch) {
    return explicitHex && /^#[0-9a-fA-F]{6}$/.test(explicitHex.trim())
      ? {
          ...swatch.visual,
          bodyHex: explicitHex.trim(),
          backHex: explicitHex.trim(),
          labelEn: colorName || swatch.labelEn,
        }
      : {
          ...swatch.visual,
          labelEn: colorName || swatch.labelEn,
        };
  }
  return resolvePhoneFinishVisual(colorName, explicitHex);
}

export function resolveDeviceCameraPresets(
  deviceKind: ViewerDeviceKind
): Record<CameraAnglePresetId, DeviceCameraPreset> {
  if (deviceKind === 'macbook') {
    return {
      hero: {
        id: 'hero',
        labelEn: 'Open Studio',
        labelAr: 'واجهة مفتوحة',
        azimuth: 0.48,
        elevation: 0.24,
        distance: 5.75,
        explodeAmount: 0,
      },
      profile: {
        id: 'profile',
        labelEn: 'I/O & Profile',
        labelAr: 'المنافذ والجانب',
        azimuth: 1.48,
        elevation: 0.14,
        distance: 5.25,
        explodeAmount: 0,
      },
      detail: {
        id: 'detail',
        labelEn: 'Liquid Retina',
        labelAr: 'الشاشة والكيبورد',
        azimuth: 0.04,
        elevation: 0.22,
        distance: 5.05,
        explodeAmount: 0,
      },
      exploded: {
        id: 'exploded',
        labelEn: 'Exploded',
        labelAr: 'تفكيك المكونات',
        azimuth: 0.72,
        elevation: 0.44,
        distance: 6.9,
        explodeAmount: 1,
      },
    };
  }

  return {
    hero: {
      id: 'hero',
      labelEn: 'Studio Front',
      labelAr: 'زاوية أمامية',
      azimuth: 0.42,
      elevation: 0.2,
      distance: 4.85,
      explodeAmount: 0,
    },
    profile: {
      id: 'profile',
      labelEn: 'Side Profile',
      labelAr: 'منظور جانبي',
      azimuth: 1.38,
      elevation: 0.16,
      distance: 4.0,
      explodeAmount: 0,
    },
    detail: {
      id: 'detail',
      labelEn: 'Close Detail',
      labelAr: 'تفاصيل دقيقة',
      azimuth: -0.62,
      elevation: 0.38,
      distance: 3.35,
      explodeAmount: 0,
    },
    exploded: {
      id: 'exploded',
      labelEn: 'Exploded',
      labelAr: 'تفكيك المكونات',
      azimuth: 0.78,
      elevation: 0.4,
      distance: 4.85,
      explodeAmount: 1,
    },
  };
}

export const MACBOOK_ARCHITECTURE_COMPONENTS: TitaniumChassisComponentSpec[] = [
  {
    id: 'cnc-unibody',
    labelEn: 'CNC Aluminum Unibody',
    labelAr: 'هيكل ألومنيوم CNC موحد',
    swatchHex: '#94A3B8',
  },
  {
    id: 'apple-silicon-soc',
    labelEn: 'Apple Silicon M-Series SoC',
    labelAr: 'معالج Apple Silicon M-Series',
    swatchHex: '#10B981',
  },
  {
    id: 'thermal-fans',
    labelEn: 'Heatpipe & Acoustic Chambers',
    labelAr: 'نظام التبريد والأنابيب الحرارية',
    swatchHex: '#C87D55',
  },
  {
    id: 'magic-keyboard',
    labelEn: 'Scissor-Switch Keyboard & Force Touch',
    labelAr: 'لوحة المفاتيح ولوحة التتبع',
    swatchHex: '#334155',
  },
  {
    id: 'liquid-retina-xdr',
    labelEn: 'Liquid Retina XDR Lid Assembly',
    labelAr: 'شاشة Liquid Retina XDR',
    swatchHex: '#38BDF8',
  },
];

export function getDeviceInternalArchitectureParts(
  deviceKind: ViewerDeviceKind
): TitaniumChassisComponentSpec[] {
  return deviceKind === 'macbook'
    ? MACBOOK_ARCHITECTURE_COMPONENTS
    : TITANIUM_CHASSIS_COMPONENTS;
}

function findSpec(
  specs: Product['specifications'] | undefined,
  pattern: RegExp
): string | undefined {
  if (!Array.isArray(specs)) return undefined;
  const hit = specs.find((s) =>
    pattern.test(`${s.group || ''} ${s.label || ''} ${s.value || ''}`)
  );
  return hit?.value?.trim() || undefined;
}

export function extractDeviceBulletSpecs(
  product: Product,
  deviceKind: ViewerDeviceKind,
  selectedStorageLabel?: string
): ViewerDeviceBulletSpec[] {
  if (deviceKind !== 'macbook') {
    const phoneSpecs: PhoneBulletSpec[] = extractPhoneBulletSpecs(
      product,
      selectedStorageLabel
    );
    return phoneSpecs;
  }

  const processorVal =
    findSpec(product.specifications, /processor|chip|cpu|gpu|m\d/i) ||
    'Apple Silicon M4 Series';
  const displayVal =
    findSpec(product.specifications, /display|screen|retina|xdr/i) ||
    'Liquid Retina XDR Display';
  const ramVal = findSpec(product.specifications, /unified\s*ram|unified\s*memory|\bram\b/i);
  const specSsdVal = findSpec(product.specifications, /\bssd\b|\bnvme\b|\bstorage\b/i);
  const normalizedSelectedStorage = selectedStorageLabel?.trim();
  const useSelectedStorage =
    Boolean(normalizedSelectedStorage) &&
    !/unified\s*memory|\bram\b/i.test(normalizedSelectedStorage || '') &&
    normalizedSelectedStorage?.toLowerCase() !== ramVal?.toLowerCase();

  const ssdVal =
    (useSelectedStorage ? normalizedSelectedStorage : undefined) ||
    specSsdVal ||
    '512GB NVMe SSD';
  const memoryStorageVal =
    ramVal && ssdVal.toLowerCase() !== ramVal.toLowerCase()
      ? `${ramVal} · ${ssdVal}`
      : ssdVal;
  const portsVal =
    findSpec(product.specifications, /ports|i\/o|thunderbolt|magsafe/i) ||
    'Thunderbolt · MagSafe 3 · HDMI';

  return [
    {
      key: 'processor',
      labelEn: 'Apple Silicon',
      labelAr: 'المعالج',
      value: processorVal,
    },
    {
      key: 'display',
      labelEn: 'Display',
      labelAr: 'الشاشة',
      value: displayVal,
    },
    {
      key: 'storage',
      labelEn: 'Memory & SSD',
      labelAr: 'الذاكرة والتخزين',
      value: memoryStorageVal,
    },
    {
      key: 'ports',
      labelEn: 'Ports & Power',
      labelAr: 'المنافذ والطاقة',
      value: portsVal,
    },
  ];
}

export const MACBOOK_STORY_BEATS: ScrollStoryChapter[] = [
  {
    id: 'mac-beat-unibody',
    chapterNumber: '01',
    kickerEn: 'Beat 01 · Unibody Enclosure',
    kickerAr: 'المرحلة 01 · الهيكل الألومنيوم الموحد',
    titleEn: 'Precision CNC Unibody & Liquid Retina Display',
    titleAr: 'هيكل ألومنيوم منحوت وشاشة Liquid Retina XDR',
    descriptionEn:
      'Machined from 100% recycled aluminum with thin bezels, diamond-cut thumb groove, and vivid color-calibrated XDR panels.',
    descriptionAr:
      'مصنوع بدقة متناهية من الألومنيوم المعاد تدويره مع حواف نحيفة وشاشة فائقة السطوع وتباين الألوان.',
    specLabelEn: 'Enclosure Material',
    specLabelAr: 'مادة الهيكل',
    specValue: '100% CNC Aluminum',
    cameraAzimuth: 0.48,
    cameraElevation: 0.24,
    cameraDistance: 5.4,
    explodeAmount: 0,
  },
  {
    id: 'mac-beat-io-keyboard',
    chapterNumber: '02',
    kickerEn: 'Beat 02 · Keyboard & Pro I/O',
    kickerAr: 'المرحلة 02 · لوحة المفاتيح والمنافذ',
    titleEn: 'Backlit Magic Keyboard, Force Touch & Thunderbolt',
    titleAr: 'لوحة مفاتيح احترافية ومنافذ Thunderbolt',
    descriptionEn:
      'Scissor-mechanism keys, expansive Force Touch glass trackpad, MagSafe 3 magnetic power, and high-bandwidth Thunderbolt expansion.',
    descriptionAr:
      'مفاتيح ميكانيكية دقيقة الملمس مع لوحة تتبع زجاجية واسعة ومنفذ MagSafe 3 وشحن سريع ومنافذ نقل فائقة السرعة.',
    specLabelEn: 'Expansion & I/O',
    specLabelAr: 'المنافذ والاتصال',
    specValue: 'MagSafe 3 + Thunderbolt',
    cameraAzimuth: 1.48,
    cameraElevation: 0.16,
    cameraDistance: 4.95,
    explodeAmount: 0.12,
  },
  {
    id: 'mac-beat-silicon',
    chapterNumber: '03',
    kickerEn: 'Beat 03 · M-Series Internal Architecture',
    kickerAr: 'المرحلة 03 · المعمارية الداخلية للمعالج',
    titleEn: 'Unified Memory SoC & Thermal Engineering',
    titleAr: 'رقاقة Apple Silicon ونظام التبريد المتقدم',
    descriptionEn:
      'Inspect the Apple Silicon logic board, copper heat-pipe thermal cooling, and multi-cell high-density battery ready for dispatch across Lebanon.',
    descriptionAr:
      'استعرض لوحة المعالج الرئيسية، نظام التبريد النحاسي، والبطارية عالية الكثافة المتوفرة مع توصيل سريع في لبنان.',
    specLabelEn: 'Architecture Layers',
    specLabelAr: 'الطبقات الهندسية',
    specValue: 'Exploded M-Series Stack',
    cameraAzimuth: 0.72,
    cameraElevation: 0.42,
    cameraDistance: 5.95,
    explodeAmount: 0.9,
  },
];

export { STUDIO_LIGHTING_PRESETS };
