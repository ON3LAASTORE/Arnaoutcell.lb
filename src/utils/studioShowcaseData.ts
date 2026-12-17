import type { Product } from '../types';
import type { StudioLightingPreset } from './smartphone3dPreviewHelpers';

export type ShowcaseCategoryId =
  | 'smartphones-tablets'
  | 'audio-creator'
  | 'gaming-peripherals'
  | 'smart-home';

export type CurrencyMode = 'USD' | 'LBP';

export type HardwareModelKey =
  | 'titanium-slate'
  | 'macbook-pro'
  | 'audio-anc'
  | 'creator-deck'
  | 'gan-smart-hub';

export type CameraAnglePresetId = 'hero' | 'profile' | 'detail' | 'exploded';

export interface HardwareFinishPreset {
  id: string;
  labelEn: string;
  labelAr: string;
  bodyHex: string;
  secondaryHex: string;
  accentHex: string;
  emissiveHex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  materialNoteEn: string;
  materialNoteAr: string;
}

export interface ShowcaseCategoryConfig {
  id: ShowcaseCategoryId;
  labelEn: string;
  labelAr: string;
  taglineEn: string;
  taglineAr: string;
  modelKey: HardwareModelKey;
  heroTitleEn: string;
  heroTitleAr: string;
  heroSubtitleEn: string;
  heroSubtitleAr: string;
  featuredSpecs: Array<{
    labelEn: string;
    labelAr: string;
    value: string;
  }>;
  preferredProductIds: string[];
  categoryKeywords: string[];
  defaultFinishId: string;
}

export interface ScrollStoryChapter {
  id: string;
  chapterNumber: string;
  kickerEn: string;
  kickerAr: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  specLabelEn: string;
  specLabelAr: string;
  specValue: string;
  cameraAzimuth: number;
  cameraElevation: number;
  cameraDistance: number;
  explodeAmount: number;
}

export interface InterpolatedStoryPose {
  chapterIndex: number;
  cameraAzimuth: number;
  cameraElevation: number;
  cameraDistance: number;
  explodeAmount: number;
}

export const DEFAULT_LBP_MARKET_RATE = 89500;

export const HARDWARE_FINISH_PRESETS: HardwareFinishPreset[] = [
  {
    id: 'brushed-titanium',
    labelEn: 'Natural Titanium',
    labelAr: 'تيتانيوم طبيعي',
    bodyHex: '#8E949E',
    secondaryHex: '#232832',
    accentHex: '#00A8E8',
    emissiveHex: '#0284C7',
    metalness: 0.92,
    roughness: 0.2,
    clearcoat: 0.35,
    materialNoteEn: 'Anodized Grade-5 Brushed Titanium',
    materialNoteAr: 'تيتانيوم مصقول عالي الصلابة',
  },
  {
    id: 'obsidian-matte',
    labelEn: 'Obsidian Carbon',
    labelAr: 'كربون أسود مطفي',
    bodyHex: '#181C24',
    secondaryHex: '#0B0E14',
    accentHex: '#38BDF8',
    emissiveHex: '#0EA5E9',
    metalness: 0.25,
    roughness: 0.62,
    clearcoat: 0.15,
    materialNoteEn: 'Soft-Touch Acoustic Matte Polymer',
    materialNoteAr: 'بوليمر مطفي مضاد للبصمات',
  },
  {
    id: 'champagne-alloy',
    labelEn: 'Desert Bronze',
    labelAr: 'برونزي صحراوي',
    bodyHex: '#B69A7B',
    secondaryHex: '#2D251E',
    accentHex: '#F59E0B',
    emissiveHex: '#D97706',
    metalness: 0.94,
    roughness: 0.22,
    clearcoat: 0.45,
    materialNoteEn: 'PVD Brushed Desert Alloy',
    materialNoteAr: 'سبائك معدنية بلمسة برونزية مصقولة',
  },
  {
    id: 'deep-cobalt',
    labelEn: 'Studio Cobalt',
    labelAr: 'أزرق استوديو معدني',
    bodyHex: '#1D4E89',
    secondaryHex: '#0F172A',
    accentHex: '#60A5FA',
    emissiveHex: '#2563EB',
    metalness: 0.85,
    roughness: 0.24,
    clearcoat: 0.65,
    materialNoteEn: 'Clearcoat Anodized Cobalt Finish',
    materialNoteAr: 'طلاء أزرق معدني بطبقة حماية لامعة',
  },
];

export const SHOWCASE_CATEGORIES: ShowcaseCategoryConfig[] = [
  {
    id: 'audio-creator',
    labelEn: 'Audio & Creator Gear',
    labelAr: 'الصوتيات ومعدات الصناع',
    taglineEn: 'Lossless ANC headphones, wireless lavalier mics & studio monitoring',
    taglineAr: 'سماعات عزل احترافية وميكروفونات لاسلكية لصناع المحتوى',
    modelKey: 'audio-anc',
    heroTitleEn: 'Precision Hardware. Delivered Across Lebanon.',
    heroTitleAr: 'هندسة تقنية دقيقة. توصيل سريع لكل لبنان.',
    heroSubtitleEn:
      'Inspect flagship smartphones, studio audio gear, creator peripherals, and smart power systems in interactive 3D before ordering.',
    heroSubtitleAr:
      'تصفح واستكشف الهواتف الرائدة، السماعات الاحترافية، ملحقات الألعاب والطاقة الذكية بتقنية ثلاثية الأبعاد قبل الطلب.',
    featuredSpecs: [
      { labelEn: 'Driver Architecture', labelAr: 'المعالج الصوتي', value: '40mm Carbon Dome' },
      { labelEn: 'Active Cancellation', labelAr: 'عزل الضوضاء', value: '-46dB Adaptive' },
      { labelEn: 'Battery Endurance', labelAr: 'عمر البطارية', value: '38 Hours' },
    ],
    preferredProductIds: ['prod-sonywh1000xm5', 'prod-acefast-t8', 'prod-jblpartybox'],
    categoryKeywords: ['headphone', 'audio', 'earbud', 'airpod', 'mic', 'speaker'],
    defaultFinishId: 'obsidian-matte',
  },
  {
    id: 'smartphones-tablets',
    labelEn: 'Smartphones & Tablets',
    labelAr: 'الهواتف والأجهزة اللوحية',
    taglineEn: 'Titanium flagships, AMOLED tablets & mobile optics',
    taglineAr: 'هواتف رائدة من التيتانيوم وأجهزة لوحية بشاشات فائقة',
    modelKey: 'titanium-slate',
    heroTitleEn: 'Sculpted Titanium. Zero Compromise.',
    heroTitleAr: 'تيتانيوم منحوت بدقة وأداء بلا تنازلات.',
    heroSubtitleEn:
      'From A18 Pro flagships to high-refresh ProMotion displays — genuine factory-sealed inventory with official Lebanon warranty.',
    heroSubtitleAr:
      'من أقوى الهواتف الذكية إلى الشاشات الاحترافية — أجهزة أصلية مختومة مع كفالة رسمية معتمدة في لبنان.',
    featuredSpecs: [
      { labelEn: 'Chassis Alloy', labelAr: 'هيكل الجهاز', value: 'Grade-5 Titanium' },
      { labelEn: 'Display Refresh', labelAr: 'تردد الشاشة', value: '120Hz LTPO OLED' },
      { labelEn: 'Warranty Coverage', labelAr: 'تغطية الكفالة', value: '12 Months Official' },
    ],
    preferredProductIds: ['prod-iphone16promax', 'prod-s25ultra', 'prod-oppo-reno16-series-5g', 'prod-greenlionsmartwatch'],
    categoryKeywords: ['phone', 'iphone', 'galaxy', 'oppo', 'tablet', 'ipad', 'smartwatch'],
    defaultFinishId: 'brushed-titanium',
  },
  {
    id: 'gaming-peripherals',
    labelEn: 'Gaming & Peripherals',
    labelAr: 'الألعاب وملحقات المكتب',
    taglineEn: 'Mechanical tactile decks, low-latency wireless controllers & hubs',
    taglineAr: 'لوحات مفاتيح ميكانيكية وملحقات تحكم عالية الاستجابة',
    modelKey: 'creator-deck',
    heroTitleEn: 'Tactile Response Built for Speed.',
    heroTitleAr: 'استجابة ميكانيكية فائقة السرعة والدقة.',
    heroSubtitleEn:
      'Hot-swappable mechanical switches, CNC rotary encoders, and tri-mode 2.4GHz wireless latency engineered for desk precision.',
    heroSubtitleAr:
      'مفاتيح ميكانيكية قابلة للتبديل، عجلات تحكم معدنية، واتصال لاسلكي منخفض التأخير لبيئة عمل وألعاب احترافية.',
    featuredSpecs: [
      { labelEn: 'Switch Actuation', labelAr: 'زمن الاستجابة', value: '1000Hz / 1ms' },
      { labelEn: 'Control Dial', labelAr: 'قرص التحكم', value: 'CNC Machined Alloy' },
      { labelEn: 'Connectivity', labelAr: 'الاتصال', value: 'USB-C · 2.4G · BT' },
    ],
    preferredProductIds: ['prod-porodogamingkb', 'prod-macbookprom4', 'prod-greenlionsmartwatch'],
    categoryKeywords: ['gaming', 'keyboard', 'mouse', 'console', 'computer', 'laptop'],
    defaultFinishId: 'deep-cobalt',
  },
  {
    id: 'smart-home',
    labelEn: 'Smart Gadgets & Home',
    labelAr: 'الأجهزة الذكية والمنزل',
    taglineEn: '140W GaN charging towers, MagSafe docks & smart home automation',
    taglineAr: 'شواحن GaN عالية القدرة ومحطات طاقة ومنازل ذكية',
    modelKey: 'gan-smart-hub',
    heroTitleEn: 'Clean Power & Smart Home Control.',
    heroTitleAr: 'طاقة ذكية فائقة الكفاءة وتحكم منزلي متكامل.',
    heroSubtitleEn:
      'Multi-port GaNPrime fast chargers, automated floor robotics, and surge-protected desktop stations tested for Lebanese grid resilience.',
    heroSubtitleAr:
      'شواحن GaN سريعة متعددة المنافذ وأجهزة منزلية ذكية مصممة لتحمل تغيرات الكهرباء وتقديم أعلى أمان في لبنان.',
    featuredSpecs: [
      { labelEn: 'Power Output', labelAr: 'قدرة الشحن', value: '140W GaNPrime PD' },
      { labelEn: 'Thermal Shield', labelAr: 'الحماية الحرارية', value: 'ActiveSense 2.0' },
      { labelEn: 'Lebanon Dispatch', labelAr: 'التوصيل داخل لبنان', value: '24–48h Express' },
    ],
    preferredProductIds: ['prod-anker737', 'prod-ugreengan100w', 'prod-xiaomirobotvac'],
    categoryKeywords: ['power', 'charger', 'smart home', 'home', 'baseus', 'ugreen', 'anker'],
    defaultFinishId: 'champagne-alloy',
  },
];

export const SCROLL_STORY_CHAPTERS: ScrollStoryChapter[] = [
  {
    id: 'chapter-silhouette',
    chapterNumber: '01',
    kickerEn: 'Sculpted Exterior',
    kickerAr: 'التصميم الخارجي المنحوت',
    titleEn: 'Anodized Alloy & Optical Glass',
    titleAr: 'سبائك معدنية مصقولة وزجاج بصري',
    descriptionEn:
      'Precision-machined housing surfaces balance featherweight ergonomics with scratch-resistant clearcoat durability for everyday studio and street carry.',
    descriptionAr:
      'هيكل مصمم بدقة متناهية يجمع بين الخفة والمتانة الفائقة لمقاومة الخدوش في الاستخدام اليومي الاحترافي.',
    specLabelEn: 'Surface Tolerance',
    specLabelAr: 'دقة التصنيع',
    specValue: '0.02 mm CNC',
    cameraAzimuth: 0.42,
    cameraElevation: 0.24,
    cameraDistance: 4.35,
    explodeAmount: 0,
  },
  {
    id: 'chapter-acoustics',
    chapterNumber: '02',
    kickerEn: 'Control & Optics',
    kickerAr: 'التحكم الدقيق والبصريات',
    titleEn: 'Tactile Rotary & Low-Latency Optics',
    titleAr: 'قرص تحكم معدني وعدسات دقيقة',
    descriptionEn:
      'Micro-knurled hardware controls and sapphire-coated optical apertures respond smoothly with zero dead zones under dynamic lighting.',
    descriptionAr:
      'مفاتيح وأقراص تحكم معدنية محفورة بدقة مع طبقات حماية بصرية تمنحك استجابة فورية وتحكماً كاملاً.',
    specLabelEn: 'Wireless Latency',
    specLabelAr: 'سرعة الاستجابة',
    specValue: '< 1.2 ms Link',
    cameraAzimuth: -0.78,
    cameraElevation: 0.32,
    cameraDistance: 3.75,
    explodeAmount: 0.15,
  },
  {
    id: 'chapter-exploded',
    chapterNumber: '03',
    kickerEn: 'Internal Architecture',
    kickerAr: 'البنية الهندسية الداخلية',
    titleEn: 'Exploded View: Drivers, Copper & Coils',
    titleAr: 'رؤية تفكيكية للمكونات الداخلية',
    descriptionEn:
      'Multi-layer acoustic isolation chambers, copper vapor thermal plates, and high-density lithium management circuitry operate cleanly inside.',
    descriptionAr:
      'غرف عزل صوتية متعددة الطبقات مع ألواح تبريد نحاسية ودوائر إدارة طاقة متقدمة لأعلى استقرار.',
    specLabelEn: 'Internal Layers',
    specLabelAr: 'الطبقات الداخلية',
    specValue: '7 Modular Tiers',
    cameraAzimuth: 0.92,
    cameraElevation: 0.44,
    cameraDistance: 4.65,
    explodeAmount: 1.0,
  },
  {
    id: 'chapter-lebanon',
    chapterNumber: '04',
    kickerEn: 'ON ALAA STORE Guarantee',
    kickerAr: 'ضمان ON ALAA STORE الرسمي',
    titleEn: 'Verified Serial & Fast Lebanon Dispatch',
    titleAr: 'كفالة موثقة وتوصيل سريع لجميع المناطق',
    descriptionEn:
      'Every device ships factory-verified from our Chouf dispatch hub directly to Beirut, Mount Lebanon, North, South, and Bekaa with COD or Whish Money.',
    descriptionAr:
      'كل جهاز يخضع لفحص الجودة ويُشحن مباشرة من مركزنا في الشوف إلى كافة المناطق اللبنانية مع الدفع عند الاستلام أو عبر Whish Money.',
    specLabelEn: 'Lebanon Coverage',
    specLabelAr: 'التغطية الجغرافية',
    specValue: '24–48h Nationwide',
    cameraAzimuth: 0.12,
    cameraElevation: 0.18,
    cameraDistance: 4.15,
    explodeAmount: 0.25,
  },
];

export const CAMERA_ANGLE_PRESETS: Record<
  CameraAnglePresetId,
  {
    labelEn: string;
    labelAr: string;
    azimuth: number;
    elevation: number;
    distance: number;
    explodeAmount: number;
  }
> = {
  hero: {
    labelEn: 'Studio Front',
    labelAr: 'زاوية أمامية',
    azimuth: 0.42,
    elevation: 0.2,
    distance: 4.85,
    explodeAmount: 0,
  },
  profile: {
    labelEn: 'Side Profile',
    labelAr: 'منظور جانبي',
    azimuth: 1.38,
    elevation: 0.16,
    distance: 4.0,
    explodeAmount: 0,
  },
  detail: {
    labelEn: 'Close Detail',
    labelAr: 'تفاصيل دقيقة',
    azimuth: -0.62,
    elevation: 0.38,
    distance: 3.35,
    explodeAmount: 0,
  },
  exploded: {
    labelEn: 'Exploded',
    labelAr: 'تفكيك المكونات',
    azimuth: 0.78,
    elevation: 0.4,
    distance: 4.65,
    explodeAmount: 1,
  },
};

export function formatShowcasePrice(
  usdPrice: number,
  currency: CurrencyMode,
  lbpRate: number = DEFAULT_LBP_MARKET_RATE
): string {
  const safeUsd = Number.isFinite(usdPrice) ? Math.max(0, usdPrice) : 0;
  if (currency === 'USD') {
    const formatted = Number.isInteger(safeUsd)
      ? safeUsd.toLocaleString('en-US')
      : safeUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `$${formatted}`;
  }

  const safeRate = Number.isFinite(lbpRate) && lbpRate > 0 ? lbpRate : DEFAULT_LBP_MARKET_RATE;
  const roundedLbp = Math.round((safeUsd * safeRate) / 1000) * 1000;
  return `${roundedLbp.toLocaleString('en-US')} L.L.`;
}

export function resolveProductsForShowcaseCategory(
  products: Product[],
  categoryId: ShowcaseCategoryId,
  maxItems: number = 4
): Product[] {
  const config =
    SHOWCASE_CATEGORIES.find((c) => c.id === categoryId) || SHOWCASE_CATEGORIES[0];
  const published = products.filter((p) => p.isPublished);

  const preferredMatches: Product[] = [];
  for (const id of config.preferredProductIds) {
    const found = published.find((p) => p.id === id);
    if (found) preferredMatches.push(found);
  }

  const seenIds = new Set(preferredMatches.map((p) => p.id));
  const keywordMatches = published.filter((p) => {
    if (seenIds.has(p.id)) return false;
    const categoryText = `${p.category} ${p.subcategory || ''}`.toLowerCase();
    const isAccessoryCarrier = /\b(backpack|bag|sleeve|case|cover|protector)\b/i.test(
      `${p.category} ${p.name}`
    );
    if (categoryId === 'smartphones-tablets' && isAccessoryCarrier) {
      return false;
    }
    const haystack = `${categoryText} ${p.brand} ${p.name}`.toLowerCase();
    return config.categoryKeywords.some((kw) => haystack.includes(kw));
  });

  const combined = [...preferredMatches, ...keywordMatches];
  if (combined.length >= maxItems) {
    return combined.slice(0, maxItems);
  }

  for (const p of published) {
    if (combined.length >= maxItems) break;
    if (!combined.some((existing) => existing.id === p.id)) {
      combined.push(p);
    }
  }

  return combined.slice(0, maxItems);
}

export function interpolateStoryPose(
  chapters: ScrollStoryChapter[],
  scrollProgress: number
): InterpolatedStoryPose {
  if (chapters.length === 0) {
    return {
      chapterIndex: 0,
      cameraAzimuth: 0.4,
      cameraElevation: 0.24,
      cameraDistance: 4.2,
      explodeAmount: 0,
    };
  }

  if (chapters.length === 1) {
    const only = chapters[0];
    return {
      chapterIndex: 0,
      cameraAzimuth: only.cameraAzimuth,
      cameraElevation: only.cameraElevation,
      cameraDistance: only.cameraDistance,
      explodeAmount: only.explodeAmount,
    };
  }

  const clamped = Math.min(1, Math.max(0, Number.isFinite(scrollProgress) ? scrollProgress : 0));
  const scaled = clamped * (chapters.length - 1);
  const idx = Math.min(chapters.length - 2, Math.floor(scaled));
  const localT = scaled - idx;
  const smoothT = localT * localT * (3 - 2 * localT); // smoothstep

  const from = chapters[idx];
  const to = chapters[idx + 1];
  const lerp = (a: number, b: number) => a + (b - a) * smoothT;

  return {
    chapterIndex: Math.min(chapters.length - 1, Math.round(scaled)),
    cameraAzimuth: lerp(from.cameraAzimuth, to.cameraAzimuth),
    cameraElevation: lerp(from.cameraElevation, to.cameraElevation),
    cameraDistance: lerp(from.cameraDistance, to.cameraDistance),
    explodeAmount: lerp(from.explodeAmount, to.explodeAmount),
  };
}

export function computeExplodedPosition(
  basePos: readonly [number, number, number],
  explodeOffset: readonly [number, number, number],
  explodeAmount: number
): [number, number, number] {
  const factor = Math.min(1, Math.max(0, Number.isFinite(explodeAmount) ? explodeAmount : 0));
  return [
    basePos[0] + explodeOffset[0] * factor,
    basePos[1] + explodeOffset[1] * factor,
    basePos[2] + explodeOffset[2] * factor,
  ];
}

export function shouldUseStaticStudioFallback(params: {
  webglSupported: boolean;
  prefersReducedMotion: boolean;
}): boolean {
  return !params.webglSupported;
}

export function getFinishPresetById(finishId: string): HardwareFinishPreset {
  return (
    HARDWARE_FINISH_PRESETS.find((f) => f.id === finishId) || HARDWARE_FINISH_PRESETS[0]
  );
}

export const STUDIO_AUTO_ROTATE_MIN_SPEED = 0.25;
export const STUDIO_AUTO_ROTATE_MAX_SPEED = 3.0;
export const STUDIO_AUTO_ROTATE_SPEED_STEP = 0.25;
export const STUDIO_AUTO_ROTATE_DEFAULT_SPEED = 1.0;

/** Base angular velocity (radians/sec) at 1.0x speed (16s full 360° turntable revolution). */
export const STUDIO_AUTO_ROTATE_BASE_RAD_PER_SEC = (Math.PI * 2) / 16;

export function clampAutoRotateSpeed(speed: number): number {
  if (!Number.isFinite(speed)) {
    return STUDIO_AUTO_ROTATE_DEFAULT_SPEED;
  }
  const clamped = Math.min(
    STUDIO_AUTO_ROTATE_MAX_SPEED,
    Math.max(STUDIO_AUTO_ROTATE_MIN_SPEED, speed)
  );
  return Math.round(clamped * 100) / 100;
}

export function toOrbitControlsAutoRotateSpeed(multiplier: number): number {
  const safeMultiplier = clampAutoRotateSpeed(multiplier);
  return Math.round(safeMultiplier * 3.75 * 100) / 100;
}

export function toAutoRotateAngularVelocity(multiplier: number): number {
  const safeMultiplier = clampAutoRotateSpeed(multiplier);
  return STUDIO_AUTO_ROTATE_BASE_RAD_PER_SEC * safeMultiplier;
}

export function formatAutoRotateSpeed(speed: number): string {
  const safe = clampAutoRotateSpeed(speed);
  const label = safe % 1 === 0 ? safe.toFixed(1) : String(safe);
  return `${label}x`;
}

export interface TitaniumChassisComponentSpec {
  id: string;
  labelEn: string;
  labelAr: string;
  swatchHex: string;
}

export const TITANIUM_CHASSIS_COMPONENTS: TitaniumChassisComponentSpec[] = [
  {
    id: 'titanium-midframe',
    labelEn: 'Grade-5 Titanium Subframe',
    labelAr: 'إطار تيتانيوم درجة خامسة',
    swatchHex: '#94A3B8',
  },
  {
    id: 'vapor-chamber',
    labelEn: 'Copper Vapor Chamber',
    labelAr: 'غرفة تبريد نحاسية',
    swatchHex: '#C87D55',
  },
  {
    id: 'logic-soc',
    labelEn: 'Dual-Stack Logic & SoC',
    labelAr: 'لوحة المعالج والشرائح',
    swatchHex: '#10B981',
  },
  {
    id: 'l-battery',
    labelEn: 'High-Density Battery',
    labelAr: 'بطارية عالية الكثافة',
    swatchHex: '#334155',
  },
  {
    id: 'magsafe-coil',
    labelEn: 'Qi2 / MagSafe Array',
    labelAr: 'ملف الشحن اللاسلكي',
    swatchHex: '#38BDF8',
  },
];

export const EXPLODED_VIEW_POSE = {
  azimuth: 0.78,
  elevation: 0.4,
  distance: 4.85,
  explodeAmount: 1,
} as const;

export const ASSEMBLED_VIEW_POSE = {
  azimuth: 0.42,
  elevation: 0.2,
  distance: 4.85,
  explodeAmount: 0,
} as const;

export function isExplodedViewActive(explodeAmount: number): boolean {
  return Number.isFinite(explodeAmount) && explodeAmount >= 0.5;
}

export function computeExplodedViewTogglePose(explodeAmount: number): {
  azimuth: number;
  elevation: number;
  distance: number;
  explodeAmount: number;
  presetId: CameraAnglePresetId;
} {
  if (isExplodedViewActive(explodeAmount)) {
    return {
      ...ASSEMBLED_VIEW_POSE,
      presetId: 'hero',
    };
  }
  return {
    ...EXPLODED_VIEW_POSE,
    presetId: 'exploded',
  };
}

export type ShowcaseStudioLightingMode =
  | 'studio'
  | 'neon-cyber'
  | 'sunset-glow'
  | 'clean-white';

export const DEFAULT_SHOWCASE_LIGHTING_MODE: ShowcaseStudioLightingMode = 'studio';

export const SHOWCASE_LIGHTING_PRESETS: readonly (StudioLightingPreset & {
  id: ShowcaseStudioLightingMode;
})[] = [
  {
    id: 'studio',
    labelEn: 'Studio',
    labelAr: 'استوديو',
    swatchHex: '#38BDF8',
    keyColor: '#FFF3E2',
    keyIntensity: 2.35,
    fillSkyColor: '#B8DCFF',
    fillGroundColor: '#090D16',
    fillIntensity: 0.88,
    rimColor: '#38BDF8',
    rimIntensity: 1.48,
    topSoftboxColor: '#E6F4FF',
    topSoftboxIntensity: 2.2,
    sideSoftboxColor: '#FFE8CC',
    sideSoftboxIntensity: 1.45,
    envIntensity: 0.94,
    exposure: 1.08,
    stageGlowRgba: 'rgba(0, 122, 255, 0.18)',
    arAccentRgb: '56, 189, 248',
  },
  {
    id: 'neon-cyber',
    labelEn: 'Neon Cyber',
    labelAr: 'نيون سايبر',
    swatchHex: '#EC4899',
    keyColor: '#E0F2FE',
    keyIntensity: 2.45,
    fillSkyColor: '#C084FC',
    fillGroundColor: '#120724',
    fillIntensity: 1.02,
    rimColor: '#EC4899',
    rimIntensity: 2.35,
    topSoftboxColor: '#38BDF8',
    topSoftboxIntensity: 2.35,
    sideSoftboxColor: '#F472B6',
    sideSoftboxIntensity: 1.9,
    envIntensity: 0.98,
    exposure: 1.12,
    stageGlowRgba: 'rgba(236, 72, 153, 0.30)',
    arAccentRgb: '236, 72, 153',
  },
  {
    id: 'sunset-glow',
    labelEn: 'Sunset Glow',
    labelAr: 'وهج الغروب',
    swatchHex: '#F97316',
    keyColor: '#FFD6A5',
    keyIntensity: 2.55,
    fillSkyColor: '#FDBA74',
    fillGroundColor: '#241008',
    fillIntensity: 0.96,
    rimColor: '#F97316',
    rimIntensity: 2.1,
    topSoftboxColor: '#FDE68A',
    topSoftboxIntensity: 2.15,
    sideSoftboxColor: '#FB923C',
    sideSoftboxIntensity: 1.85,
    envIntensity: 0.9,
    exposure: 1.1,
    stageGlowRgba: 'rgba(249, 115, 22, 0.28)',
    arAccentRgb: '249, 115, 22',
  },
  {
    id: 'clean-white',
    labelEn: 'Clean White',
    labelAr: 'أبيض نقي',
    swatchHex: '#F8FAFC',
    keyColor: '#FFFFFF',
    keyIntensity: 2.75,
    fillSkyColor: '#F8FAFC',
    fillGroundColor: '#64748B',
    fillIntensity: 1.38,
    rimColor: '#FFFFFF',
    rimIntensity: 1.85,
    topSoftboxColor: '#FFFFFF',
    topSoftboxIntensity: 2.6,
    sideSoftboxColor: '#F8FAFC',
    sideSoftboxIntensity: 2.0,
    envIntensity: 1.28,
    exposure: 1.22,
    stageGlowRgba: 'rgba(248, 250, 252, 0.42)',
    arAccentRgb: '248, 250, 252',
  },
] as const;

export function getShowcaseLightingPreset(
  mode?: ShowcaseStudioLightingMode | string | null
): StudioLightingPreset & { id: ShowcaseStudioLightingMode } {
  return (
    SHOWCASE_LIGHTING_PRESETS.find((preset) => preset.id === mode) ||
    SHOWCASE_LIGHTING_PRESETS[0]
  );
}

