import type {
  Category,
  Product,
  ProductColorOption,
  ProductVariant,
} from '../types';
import {
  calculateVariantUnitPrice,
  getProductColorOptions,
  isCapacityAvailableForColor,
  resolveAllowedCapacityForColor,
  resolveProductImageForColor,
} from './colorVariantHelpers';
import type { HardwareFinishPreset, ScrollStoryChapter } from './studioShowcaseData';

export type PhoneCameraStyle =
  | 'tri-pro'
  | 'quad-vertical'
  | 'halo-ring'
  | 'dual-island'
  | 'rugged-octo';

export interface PhoneFinishVisual {
  id: string;
  labelEn: string;
  labelAr: string;
  bodyHex: string;
  secondaryHex: string;
  accentHex: string;
  emissiveHex: string;
  backHex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  materialNoteEn: string;
  materialNoteAr: string;
}

export interface PhoneBulletSpec {
  key: 'display' | 'camera' | 'battery' | 'storage';
  labelEn: string;
  labelAr: string;
  value: string;
}

export interface ResolvedPhoneSelection {
  phone: Product;
  colorOptions: ProductColorOption[];
  activeColor: ProductColorOption | undefined;
  activeColorName: string;
  activeColorImage: string;
  finishVisual: PhoneFinishVisual;
  finishPreset: HardwareFinishPreset;
  capacityVariants: ProductVariant[];
  activeVariant: ProductVariant | undefined;
  storageLabel: string;
  unitPrice: number;
  originalUnitPrice: number;
  hasDiscount: boolean;
  availableStock: number;
  inStock: boolean;
  cameraStyle: PhoneCameraStyle;
}

const PHONE_COLOR_AR_MAP: Record<string, string> = {
  'desert titanium': 'تيتانيوم صحراوي',
  'natural titanium': 'تيتانيوم طبيعي',
  'white titanium': 'تيتانيوم أبيض',
  'black titanium': 'تيتانيوم أسود',
  'titanium gray': 'تيتانيوم رمادي',
  'titanium black': 'تيتانيوم أسود',
  'titanium silver': 'تيتانيوم فضي',
  black: 'أسود',
  white: 'أبيض',
  gray: 'رمادي',
  grey: 'رمادي',
  burgundy: 'عنابي برغندي',
  orange: 'برتقالي',
  'pearl white': 'أبيض لؤلؤي',
  'space black': 'أسود فضائي',
  'cosmic blue': 'أزرق كوني',
  'nebula silver': 'فضي سحابي',
  'space brown': 'بني معدني',
  'pop planet white': 'أبيض لؤلؤي',
  'cosmic purple': 'بنفسجي كوني',
  'cyberpunk gold': 'ذهبي معدني',
  'mineral silver': 'فضي معدني',
  'volcano black': 'أسود بركاني',
};

function sanitizeColorHex(raw?: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : undefined;
}

function slugifyColorName(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'custom-finish'
  );
}

/**
 * Resolves calibrated PBR material characteristics and studio hex palette from a phone's
 * catalog color name (and optional explicit swatch hex).
 */
export function resolvePhoneFinishVisual(
  colorName: string,
  explicitHex?: string
): PhoneFinishVisual {
  const cleanName = (colorName || 'Natural Titanium').trim();
  const key = cleanName.toLowerCase();
  const labelAr = PHONE_COLOR_AR_MAP[key] || cleanName;
  const id = `phone-finish-${slugifyColorName(cleanName)}`;
  const validHex = sanitizeColorHex(explicitHex);

  let visual: PhoneFinishVisual;

  if (/(desert|gold|bronze|champagne|sand|amber)/i.test(key)) {
    visual = {
      id,
      labelEn: cleanName,
      labelAr,
      bodyHex: '#B99A7B',
      secondaryHex: '#332920',
      backHex: '#9E8165',
      accentHex: '#F59E0B',
      emissiveHex: '#D97706',
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.42,
      materialNoteEn: 'PVD Brushed Desert Titanium Frame',
      materialNoteAr: 'إطار تيتانيوم صحراوي مصقول',
    };
  } else if (/(burgundy|wine|maroon|crimson|brown)/i.test(key)) {
    visual = {
      id,
      labelEn: cleanName,
      labelAr,
      bodyHex: '#7A2436',
      secondaryHex: '#2C0D15',
      backHex: '#5C1827',
      accentHex: '#FB7185',
      emissiveHex: '#E11D48',
      metalness: 0.58,
      roughness: 0.26,
      clearcoat: 0.78,
      materialNoteEn: 'Deep Satin Burgundy Optical Glass',
      materialNoteAr: 'زجاج برغندي عميق بلمسة مخملية',
    };
  } else if (/(orange|coral|sunset|copper)/i.test(key)) {
    visual = {
      id,
      labelEn: cleanName,
      labelAr,
      bodyHex: '#D85E27',
      secondaryHex: '#34160A',
      backHex: '#BA4B1B',
      accentHex: '#FBBF24',
      emissiveHex: '#EA580C',
      metalness: 0.6,
      roughness: 0.24,
      clearcoat: 0.72,
      materialNoteEn: 'Anodized Vibrant Orange Finish',
      materialNoteAr: 'طلاء برتقالي أنودي عالي اللمعان',
    };
  } else if (/(white|pearl|cream|starlight)/i.test(key)) {
    visual = {
      id,
      labelEn: cleanName,
      labelAr,
      bodyHex: '#E2E7EE',
      secondaryHex: '#94A3B8',
      backHex: '#EEF2F7',
      accentHex: '#007AFF',
      emissiveHex: '#0284C7',
      metalness: 0.48,
      roughness: 0.2,
      clearcoat: 0.85,
      materialNoteEn: 'Frost-Etched Ceramic White Glass',
      materialNoteAr: 'زجاج سيراميك أبيض مطفي',
    };
  } else if (/(black|obsidian|graphite|midnight|volcano|dark)/i.test(key)) {
    visual = {
      id,
      labelEn: cleanName,
      labelAr,
      bodyHex: '#202632',
      secondaryHex: '#0D1119',
      backHex: '#151922',
      accentHex: '#38BDF8',
      emissiveHex: '#007AFF',
      metalness: 0.8,
      roughness: 0.26,
      clearcoat: 0.48,
      materialNoteEn: 'PVD Stealth Black Titanium',
      materialNoteAr: 'تيتانيوم أسود مطلي بالبخار',
    };
  } else if (/(blue|navy|cobalt|cyan|teal)/i.test(key)) {
    visual = {
      id,
      labelEn: cleanName,
      labelAr,
      bodyHex: '#1E4E8C',
      secondaryHex: '#0F2242',
      backHex: '#163B6B',
      accentHex: '#60A5FA',
      emissiveHex: '#2563EB',
      metalness: 0.82,
      roughness: 0.22,
      clearcoat: 0.65,
      materialNoteEn: 'Anodized Cosmic Cobalt Alloy',
      materialNoteAr: 'سبيكة أزرق كوني معدنية',
    };
  } else if (/(purple|violet|lavender|iris)/i.test(key)) {
    visual = {
      id,
      labelEn: cleanName,
      labelAr,
      bodyHex: '#6E49AA',
      secondaryHex: '#21133A',
      backHex: '#543589',
      accentHex: '#C084FC',
      emissiveHex: '#9333EA',
      metalness: 0.68,
      roughness: 0.24,
      clearcoat: 0.72,
      materialNoteEn: 'HoloVerse Iridescent Violet',
      materialNoteAr: 'بنفسجي قزحي بتقنية HoloVerse',
    };
  } else if (/(gray|grey)/i.test(key)) {
    visual = {
      id,
      labelEn: cleanName,
      labelAr,
      bodyHex: '#68717E',
      secondaryHex: '#212733',
      backHex: '#525A66',
      accentHex: '#38BDF8',
      emissiveHex: '#0EA5E9',
      metalness: 0.88,
      roughness: 0.22,
      clearcoat: 0.36,
      materialNoteEn: 'Brushed Slate Titanium Frame',
      materialNoteAr: 'هيكل تيتانيوم رمادي مصقول',
    };
  } else {
    visual = {
      id,
      labelEn: cleanName,
      labelAr,
      bodyHex: '#9EA5B0',
      secondaryHex: '#282E38',
      backHex: '#848B96',
      accentHex: '#38BDF8',
      emissiveHex: '#007AFF',
      metalness: 0.92,
      roughness: 0.19,
      clearcoat: 0.38,
      materialNoteEn: 'Grade-5 Brushed Titanium Frame',
      materialNoteAr: 'إطار تيتانيوم طبيعي درجة خامسة',
    };
  }

  if (validHex) {
    visual = {
      ...visual,
      bodyHex: validHex,
      backHex: validHex,
    };
  }

  return visual;
}

export function buildPhoneFinishPreset(visual: PhoneFinishVisual): HardwareFinishPreset {
  return {
    id: visual.id,
    labelEn: visual.labelEn,
    labelAr: visual.labelAr,
    bodyHex: visual.bodyHex,
    secondaryHex: visual.secondaryHex,
    accentHex: visual.accentHex,
    emissiveHex: visual.emissiveHex,
    metalness: visual.metalness,
    roughness: visual.roughness,
    clearcoat: visual.clearcoat,
    materialNoteEn: visual.materialNoteEn,
    materialNoteAr: visual.materialNoteAr,
  };
}

export type PreviewerFinishSwatchId =
  | 'desert-titanium'
  | 'natural-titanium'
  | 'black'
  | 'white';

export interface PreviewerFinishSwatchOption {
  id: PreviewerFinishSwatchId;
  colorName: string;
  labelEn: string;
  labelAr: string;
  swatchHex: string;
  visual: PhoneFinishVisual;
  finishPreset: HardwareFinishPreset;
}

const PREVIEWER_SWATCH_DEFS: Array<{
  id: PreviewerFinishSwatchId;
  colorName: string;
  labelAr: string;
}> = [
  { id: 'desert-titanium', colorName: 'Desert Titanium', labelAr: 'تيتانيوم صحراوي' },
  { id: 'natural-titanium', colorName: 'Natural Titanium', labelAr: 'تيتانيوم طبيعي' },
  { id: 'black', colorName: 'Black', labelAr: 'أسود' },
  { id: 'white', colorName: 'White', labelAr: 'أبيض' },
];

export const PREVIEWER_FINISH_SWATCHES: PreviewerFinishSwatchOption[] = PREVIEWER_SWATCH_DEFS.map(
  (def) => {
    const visual = resolvePhoneFinishVisual(def.colorName);
    return {
      id: def.id,
      colorName: def.colorName,
      labelEn: def.colorName,
      labelAr: def.labelAr,
      swatchHex: visual.bodyHex,
      visual,
      finishPreset: buildPhoneFinishPreset(visual),
    };
  }
);

export function getPreviewerFinishSwatchById(
  swatchId?: string | null
): PreviewerFinishSwatchOption {
  return (
    PREVIEWER_FINISH_SWATCHES.find((opt) => opt.id === swatchId) ||
    PREVIEWER_FINISH_SWATCHES[1]
  );
}

export function matchPreviewerSwatchIdFromColorName(
  colorName?: string | null
): PreviewerFinishSwatchId | null {
  const key = (colorName || '').trim().toLowerCase();
  if (!key) return null;
  if (/(desert|gold|bronze|champagne|sand|amber)/i.test(key)) return 'desert-titanium';
  if (/natural/i.test(key)) return 'natural-titanium';
  if (/(black|obsidian|graphite|midnight|volcano|dark)/i.test(key)) return 'black';
  if (/(white|pearl|cream|starlight)/i.test(key)) return 'white';
  return null;
}

export function findMatchingCatalogColorName(
  colorOptions: readonly ProductColorOption[],
  swatch: PreviewerFinishSwatchOption
): string | undefined {
  if (!Array.isArray(colorOptions) || colorOptions.length === 0) return undefined;
  const targetLower = swatch.colorName.toLowerCase();
  const exact = colorOptions.find((opt) => opt.name.trim().toLowerCase() === targetLower);
  if (exact) return exact.name;
  const familyMatch = colorOptions.find(
    (opt) => matchPreviewerSwatchIdFromColorName(opt.name) === swatch.id
  );
  return familyMatch?.name;
}

/**
 * Infers the authentic rear camera island layout per smartphone family.
 */
export function resolvePhoneCameraStyle(
  product: Pick<Product, 'id' | 'brand' | 'name' | 'subcategory'>
): PhoneCameraStyle {
  const haystack = `${product.id} ${product.brand} ${product.name} ${product.subcategory || ''}`.toLowerCase();
  if (/doogee|rugged/i.test(haystack)) return 'rugged-octo';
  if (/samsung|galaxy/i.test(haystack)) return 'quad-vertical';
  if (/find x|hasselblad/i.test(haystack)) return 'halo-ring';
  if (/iphone|apple/i.test(haystack)) return 'tri-pro';
  return 'dual-island';
}

/**
 * Isolated read-only registry for optional Draco/Meshopt `.glb`/`.gltf` assets keyed by product ID
 * or SKU, keeping the restored Firestore Product schema untouched while preserving GLB pipeline support.
 */
export const MOBILE_PHONE_3D_MODEL_URLS: Record<string, string> = {};

export function resolvePhoneModel3dUrl(
  product: Pick<Product, 'id' | 'sku'> | null | undefined,
  registry: Record<string, string> = MOBILE_PHONE_3D_MODEL_URLS
): string | undefined {
  if (!product) return undefined;
  const byId = product.id ? registry[product.id.trim()] : undefined;
  if (typeof byId === 'string' && byId.trim()) return byId.trim();
  const bySku = product.sku ? registry[product.sku.trim()] : undefined;
  if (typeof bySku === 'string' && bySku.trim()) return bySku.trim();
  return undefined;
}

function buildPhoneCategoryNameSet(categories?: readonly Category[]): Set<string> {
  const phoneCategoryNames = new Set<string>([
    'phones',
    'mobile phones',
    'smartphones',
    'الهواتف الذكية',
  ]);

  if (Array.isArray(categories)) {
    for (const cat of categories) {
      const slug = (cat.slug || '').trim().toLowerCase();
      const id = (cat.id || '').trim().toLowerCase();
      const name = (cat.name || '').trim().toLowerCase();
      if (
        slug === 'phones' ||
        slug === 'mobile-phones' ||
        id === 'cat-phones' ||
        /^(mobile\s*)?phones$/.test(name)
      ) {
        if (cat.name) phoneCategoryNames.add(cat.name.trim().toLowerCase());
        if (cat.nameAr) phoneCategoryNames.add(cat.nameAr.trim().toLowerCase());
        if (cat.slug) phoneCategoryNames.add(cat.slug.trim().toLowerCase());
      }
    }
  }

  return phoneCategoryNames;
}

/**
 * Returns true if the given product belongs to the published Mobile Phones category.
 */
export function isMobilePhoneProduct(
  product: Pick<Product, 'category' | 'isPublished'> | null | undefined,
  categories?: readonly Category[]
): boolean {
  if (!product || product.isPublished === false) return false;
  const phoneCategoryNames = buildPhoneCategoryNameSet(categories);
  const cat = (product.category || '').trim().toLowerCase();
  return phoneCategoryNames.has(cat);
}

/**
 * Strictly filters live published catalog items belonging to the "Mobile Phones" category.
 */
export function getMobilePhoneProducts(
  products: readonly Product[],
  categories?: readonly Category[]
): Product[] {
  if (!Array.isArray(products) || products.length === 0) return [];
  const phoneCategoryNames = buildPhoneCategoryNameSet(categories);

  return products.filter((product) => {
    if (!product || product.isPublished === false) return false;
    const cat = (product.category || '').trim().toLowerCase();
    return phoneCategoryNames.has(cat);
  });
}

function findSpecValue(
  specs: Product['specifications'] | undefined,
  patterns: RegExp[]
): string | undefined {
  if (!Array.isArray(specs)) return undefined;
  for (const pat of patterns) {
    const match = specs.find((s) =>
      pat.test(`${s.group || ''} ${s.label || ''} ${s.value || ''}`)
    );
    if (match?.value?.trim()) return match.value.trim();
  }
  return undefined;
}

function inferStorageFromProduct(product: Product): string {
  const fromSpec = findSpecValue(product.specifications, [
    /\b(internal\s*storage|storage|rom|memory|ram\s*&\s*storage)\b/i,
  ]);
  if (fromSpec) {
    const capMatch = fromSpec.match(/\b(\d+\s*(?:GB|TB)(?:\s*\/\s*\d+\s*(?:GB|TB))*)\b/i);
    if (capMatch) return fromSpec;
  }

  const nameMatch = product.name.match(/\b(\d+(?:\s*GB|\s*TB)(?:\s*\+\s*\d+GB)?)\b/i);
  if (nameMatch) return nameMatch[1].replace(/\s+/g, '');

  return '128GB / 256GB';
}

/**
 * Extracts concise bulleted hardware specs (Display, Camera, Battery, Storage)
 * dynamically from the active phone product.
 */
export function extractPhoneBulletSpecs(
  product: Product,
  selectedStorageLabel?: string
): PhoneBulletSpec[] {
  const displayVal =
    findSpecValue(product.specifications, [/display|screen|oled|amoled|lcd|front\s*\/\s*rear/i]) ||
    '120Hz High-Refresh Display';

  const cameraVal =
    findSpecValue(product.specifications, [/camera|sensor|telephoto|periscope|optic|portrait/i]) ||
    'Pro Optical Camera System';

  const batteryVal =
    findSpecValue(product.specifications, [/battery|charging|charge|supervooc|magsafe|mah/i]) ||
    'All-Day High-Density Battery';

  const storageVal =
    selectedStorageLabel?.trim() || inferStorageFromProduct(product);

  return [
    {
      key: 'display',
      labelEn: 'Display',
      labelAr: 'الشاشة',
      value: displayVal,
    },
    {
      key: 'camera',
      labelEn: 'Camera',
      labelAr: 'الكاميرا',
      value: cameraVal,
    },
    {
      key: 'battery',
      labelEn: 'Battery & Power',
      labelAr: 'البطارية والشحن',
      value: batteryVal,
    },
    {
      key: 'storage',
      labelEn: 'Storage & Memory',
      labelAr: 'السعة والذاكرة',
      value: storageVal,
    },
  ];
}

/**
 * Resolves the exact selected color swatch, active capacity variant, live pricing,
 * stock status, and visual shader preset for a Mobile Phones item.
 */
export function resolveActivePhoneSelection(
  phone: Product,
  preferredColorName?: string,
  preferredVariantId?: string
): ResolvedPhoneSelection {
  const colorOptions = getProductColorOptions(phone);
  const activeColor =
    colorOptions.find(
      (opt) =>
        preferredColorName &&
        opt.name.trim().toLowerCase() === preferredColorName.trim().toLowerCase()
    ) || colorOptions[0];

  const activeColorName = activeColor?.name || '';

  const allVariants = Array.isArray(phone.variants) ? phone.variants : [];
  const capacityVariants = allVariants.filter(
    (v) => !v.id.startsWith('var-color-') && !v.color
  );

  const activeVariant = resolveAllowedCapacityForColor(
    capacityVariants,
    preferredVariantId,
    activeColor
  );

  const activeColorImage = resolveProductImageForColor(
    phone,
    activeColorName || undefined,
    activeVariant
  );

  const basePrice = activeVariant ? Number(activeVariant.price) || phone.price : phone.price;
  const unitPrice = calculateVariantUnitPrice(basePrice, activeColor);
  const originalBase =
    typeof phone.originalPrice === 'number' && phone.originalPrice > phone.price
      ? phone.originalPrice + (unitPrice - phone.price)
      : unitPrice;
  const hasDiscount = originalBase > unitPrice;

  const availableStock = activeVariant ? Math.max(0, activeVariant.stock) : Math.max(0, phone.stock);
  const inStock = availableStock > 0 && phone.stock > 0;

  const storageLabel = activeVariant?.name || inferStorageFromProduct(phone);

  const finishVisual = resolvePhoneFinishVisual(
    activeColorName || phone.name,
    activeColor?.hex
  );
  const finishPreset = buildPhoneFinishPreset(finishVisual);
  const cameraStyle = resolvePhoneCameraStyle(phone);

  return {
    phone,
    colorOptions,
    activeColor,
    activeColorName,
    activeColorImage,
    finishVisual,
    finishPreset,
    capacityVariants: capacityVariants.filter((v) =>
      isCapacityAvailableForColor(v.id, activeColor)
    ),
    activeVariant,
    storageLabel,
    unitPrice,
    originalUnitPrice: Math.max(unitPrice, Math.round(originalBase * 100) / 100),
    hasDiscount,
    availableStock,
    inStock,
    cameraStyle,
  };
}

export const PHONE_STORY_BEATS: ScrollStoryChapter[] = [
  {
    id: 'beat-hero-angle',
    chapterNumber: '01',
    kickerEn: 'Beat 01 · Hero Overview',
    kickerAr: 'المرحلة 01 · الإطلالة الرئيسية',
    titleEn: 'Sculpted Chassis & Live OLED Surface',
    titleAr: 'تصميم منحوت وشاشة OLED نابضة',
    descriptionEn:
      'Viewed at a floating 3/4 studio angle with cursor-reactive rim lighting, precision chamfered rails, and crisp product screen textures.',
    descriptionAr:
      'استعراض الهاتف بزاوية ثلاثية أبعاد مع إضاءة محيطية تتفاعل مع المؤشر وإطار معدني مصقول بدقة عالية.',
    specLabelEn: 'Front Display Architecture',
    specLabelAr: 'معمارية الشاشة الأمامية',
    specValue: 'Anti-Reflective Glass',
    cameraAzimuth: 0.42,
    cameraElevation: 0.16,
    cameraDistance: 4.55,
    explodeAmount: 0,
  },
  {
    id: 'beat-camera-frame',
    chapterNumber: '02',
    kickerEn: 'Beat 02 · Camera & Frame Close-Up',
    kickerAr: 'المرحلة 02 · وحدة الكاميرا والإطار',
    titleEn: 'Precision Optics & Metallic Frame Finish',
    titleAr: 'وحدة الكاميرا الاحترافية وتشطيب الإطار المعدني',
    descriptionEn:
      'Orbit directly onto the rear optical island, sapphire-ringed lenses, and brushed metallic edges matched in real time to your chosen color variant.',
    descriptionAr:
      'دوران سلس نحو الكاميرا الخلفية والعدسات المحمية بالياقوت مع تشطيب معدني يطابق اللون المختار بدقة.',
    specLabelEn: 'Rear Optical System',
    specLabelAr: 'النظام البصري الخلفي',
    specValue: 'Pro Multi-Lens Array',
    cameraAzimuth: 2.62,
    cameraElevation: 0.16,
    cameraDistance: 4.15,
    explodeAmount: 0.08,
  },
  {
    id: 'beat-configurator',
    chapterNumber: '03',
    kickerEn: 'Beat 03 · Finish & Storage Configurator',
    kickerAr: 'المرحلة 03 · تخصيص اللون والسعة',
    titleEn: 'Choose Your Finish, Capacity & Fast Lebanon Dispatch',
    titleAr: 'اختر اللون والسعة وتوصيل سريع لكل لبنان',
    descriptionEn:
      'Select factory finish swatches and live storage configurations synced to genuine stock in our Chouf hub for 24–48h nationwide delivery.',
    descriptionAr:
      'اختر اللون والسعة التخزينية المتوفرة مباشرة في مخزون الشوف مع كفالة رسمية وتوصيل خلال 24–48 ساعة.',
    specLabelEn: 'Lebanon Fulfillment',
    specLabelAr: 'التوصيل داخل لبنان',
    specValue: '24–48h Dispatch',
    cameraAzimuth: -0.48,
    cameraElevation: 0.2,
    cameraDistance: 4.15,
    explodeAmount: 0.26,
  },
];
