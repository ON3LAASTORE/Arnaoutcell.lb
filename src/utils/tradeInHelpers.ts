import { Language, Product } from '../types';
import { convertUsdToLbp, formatLbpNumber } from './currencyRateHelpers';
import { computeProductPricingMetrics, formatUsdAmount } from './productCardHelpers';
import { resolveFullResolutionImageUrl } from './imageResolutionHelpers';
import { getLocalProductFallbackByCategory } from './localAssetRecovery';

export type TradeInBrand = 'Apple' | 'Samsung' | 'Xiaomi' | 'Google' | 'OnePlus' | 'Other';
export type TradeInStorage = '64GB' | '128GB' | '256GB' | '512GB' | '1TB';
export type TradeInCondition = 'mint' | 'good' | 'fair' | 'damaged';
export type TradeInBatteryHealth = '90-100' | '80-89' | 'below-80' | 'unknown';
export type TradeInIssueKey =
  | 'screen'
  | 'cameras'
  | 'charging'
  | 'biometrics'
  | 'backGlass'
  | 'carrierLocked';

export interface TradeInDeviceModel {
  id: string;
  brand: Exclude<TradeInBrand, 'Other'>;
  name: string;
  year: number;
  baseValueUsd: number;
  baseStorage: TradeInStorage;
  storages: TradeInStorage[];
  keywords?: string[];
}

export interface TradeInOptionMeta<T extends string> {
  id: T;
  labelEn: string;
  labelAr: string;
  descriptionEn: string;
  descriptionAr: string;
}

export interface TradeInEstimateInput {
  brand: TradeInBrand;
  deviceId: string | null;
  customDeviceName?: string;
  customEstimatedValueUsd?: number;
  storage: TradeInStorage;
  condition: TradeInCondition;
  batteryHealth: TradeInBatteryHealth;
  issues: TradeInIssueKey[];
  hasOriginalBox: boolean;
}

export interface TradeInAdjustmentLine {
  key: 'base' | 'storage' | 'condition' | 'battery' | 'issues' | 'box';
  labelEn: string;
  labelAr: string;
  detailEn?: string;
  detailAr?: string;
  amountUsd: number;
}

export interface TradeInEstimateResult {
  deviceLabel: string;
  baseValueUsd: number;
  midValueUsd: number;
  lowValueUsd: number;
  highValueUsd: number;
  midValueLbp: number;
  lowValueLbp: number;
  highValueLbp: number;
  formattedRangeUsd: string;
  formattedMidUsd: string;
  formattedRangeLbp: string;
  gradeLabelEn: string;
  gradeLabelAr: string;
  isMinimumFloor: boolean;
  isRecycleOnly: boolean;
  adjustments: TradeInAdjustmentLine[];
  lbpRateUsed: number;
}

export interface TradeInUpgradeSummary {
  upgradePriceUsd: number;
  upgradePriceLbp: number;
  netBalanceMidUsd: number;
  netBalanceLowUsd: number;
  netBalanceHighUsd: number;
  netBalanceMidLbp: number;
  storeCreditUsd: number;
  storeCreditLbp: number;
  isFullyCovered: boolean;
  savingsPercent: number;
  formattedUpgradePriceUsd: string;
  formattedNetBalanceUsd: string;
  formattedNetBalanceRangeUsd: string;
  formattedNetBalanceLbp: string;
  formattedStoreCreditUsd: string;
  formattedStoreCreditLbp: string;
}

export interface UpgradePhoneOption {
  id: string;
  title: string;
  titleAr: string;
  brand: string;
  imageUrl: string;
  priceUsd: number;
  originalPriceUsd: number | null;
  stock: number;
  formattedPriceUsd: string;
  formattedPriceLbp: string;
  variantSummary: string | null;
}

export const TRADE_IN_BRANDS: readonly TradeInBrand[] = [
  'Apple',
  'Samsung',
  'Xiaomi',
  'Google',
  'OnePlus',
  'Other',
];

export const ALL_TRADE_IN_STORAGES: readonly TradeInStorage[] = [
  '64GB',
  '128GB',
  '256GB',
  '512GB',
  '1TB',
];

export const TRADE_IN_DEVICES: readonly TradeInDeviceModel[] = [
  // Apple
  { id: 'iphone-16-pro-max', brand: 'Apple', name: 'iPhone 16 Pro Max', year: 2024, baseValueUsd: 820, baseStorage: '256GB', storages: ['256GB', '512GB', '1TB'], keywords: ['16pm', 'apple'] },
  { id: 'iphone-16-pro', brand: 'Apple', name: 'iPhone 16 Pro', year: 2024, baseValueUsd: 710, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB', '1TB'], keywords: ['16p', 'apple'] },
  { id: 'iphone-16-plus', brand: 'Apple', name: 'iPhone 16 Plus', year: 2024, baseValueUsd: 560, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB'] },
  { id: 'iphone-16', brand: 'Apple', name: 'iPhone 16', year: 2024, baseValueUsd: 500, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB'] },
  { id: 'iphone-15-pro-max', brand: 'Apple', name: 'iPhone 15 Pro Max', year: 2023, baseValueUsd: 640, baseStorage: '256GB', storages: ['256GB', '512GB', '1TB'], keywords: ['15pm'] },
  { id: 'iphone-15-pro', brand: 'Apple', name: 'iPhone 15 Pro', year: 2023, baseValueUsd: 540, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB', '1TB'], keywords: ['15p'] },
  { id: 'iphone-15-plus', brand: 'Apple', name: 'iPhone 15 Plus', year: 2023, baseValueUsd: 430, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB'] },
  { id: 'iphone-15', brand: 'Apple', name: 'iPhone 15', year: 2023, baseValueUsd: 390, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB'] },
  { id: 'iphone-14-pro-max', brand: 'Apple', name: 'iPhone 14 Pro Max', year: 2022, baseValueUsd: 480, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB', '1TB'], keywords: ['14pm'] },
  { id: 'iphone-14-pro', brand: 'Apple', name: 'iPhone 14 Pro', year: 2022, baseValueUsd: 410, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB', '1TB'] },
  { id: 'iphone-14', brand: 'Apple', name: 'iPhone 14', year: 2022, baseValueUsd: 300, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB'] },
  { id: 'iphone-13-pro-max', brand: 'Apple', name: 'iPhone 13 Pro Max', year: 2021, baseValueUsd: 370, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB', '1TB'], keywords: ['13pm'] },
  { id: 'iphone-13-pro', brand: 'Apple', name: 'iPhone 13 Pro', year: 2021, baseValueUsd: 315, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB', '1TB'] },
  { id: 'iphone-13', brand: 'Apple', name: 'iPhone 13', year: 2021, baseValueUsd: 245, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB'] },
  { id: 'iphone-12-pro-max', brand: 'Apple', name: 'iPhone 12 Pro Max', year: 2020, baseValueUsd: 265, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB'] },
  { id: 'iphone-12', brand: 'Apple', name: 'iPhone 12', year: 2020, baseValueUsd: 175, baseStorage: '64GB', storages: ['64GB', '128GB', '256GB'] },
  { id: 'iphone-11-pro-max', brand: 'Apple', name: 'iPhone 11 Pro Max', year: 2019, baseValueUsd: 185, baseStorage: '64GB', storages: ['64GB', '256GB', '512GB'] },
  { id: 'iphone-11', brand: 'Apple', name: 'iPhone 11', year: 2019, baseValueUsd: 130, baseStorage: '64GB', storages: ['64GB', '128GB', '256GB'] },

  // Samsung
  { id: 'galaxy-s25-ultra', brand: 'Samsung', name: 'Galaxy S25 Ultra', year: 2025, baseValueUsd: 720, baseStorage: '256GB', storages: ['256GB', '512GB', '1TB'], keywords: ['s25u'] },
  { id: 'galaxy-s24-ultra', brand: 'Samsung', name: 'Galaxy S24 Ultra', year: 2024, baseValueUsd: 590, baseStorage: '256GB', storages: ['256GB', '512GB', '1TB'], keywords: ['s24u'] },
  { id: 'galaxy-s24-plus', brand: 'Samsung', name: 'Galaxy S24+', year: 2024, baseValueUsd: 420, baseStorage: '256GB', storages: ['256GB', '512GB'] },
  { id: 'galaxy-s24', brand: 'Samsung', name: 'Galaxy S24', year: 2024, baseValueUsd: 340, baseStorage: '128GB', storages: ['128GB', '256GB'] },
  { id: 'galaxy-s23-ultra', brand: 'Samsung', name: 'Galaxy S23 Ultra', year: 2023, baseValueUsd: 410, baseStorage: '256GB', storages: ['256GB', '512GB', '1TB'], keywords: ['s23u'] },
  { id: 'galaxy-s23', brand: 'Samsung', name: 'Galaxy S23', year: 2023, baseValueUsd: 250, baseStorage: '128GB', storages: ['128GB', '256GB'] },
  { id: 'galaxy-s22-ultra', brand: 'Samsung', name: 'Galaxy S22 Ultra', year: 2022, baseValueUsd: 295, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB'] },
  { id: 'galaxy-z-fold-6', brand: 'Samsung', name: 'Galaxy Z Fold 6', year: 2024, baseValueUsd: 780, baseStorage: '256GB', storages: ['256GB', '512GB', '1TB'] },
  { id: 'galaxy-z-fold-5', brand: 'Samsung', name: 'Galaxy Z Fold 5', year: 2023, baseValueUsd: 560, baseStorage: '256GB', storages: ['256GB', '512GB', '1TB'] },
  { id: 'galaxy-z-flip-6', brand: 'Samsung', name: 'Galaxy Z Flip 6', year: 2024, baseValueUsd: 430, baseStorage: '256GB', storages: ['256GB', '512GB'] },
  { id: 'galaxy-a55', brand: 'Samsung', name: 'Galaxy A55 5G', year: 2024, baseValueUsd: 195, baseStorage: '128GB', storages: ['128GB', '256GB'] },
  { id: 'galaxy-a54', brand: 'Samsung', name: 'Galaxy A54 5G', year: 2023, baseValueUsd: 145, baseStorage: '128GB', storages: ['128GB', '256GB'] },

  // Xiaomi
  { id: 'xiaomi-14-ultra', brand: 'Xiaomi', name: 'Xiaomi 14 Ultra', year: 2024, baseValueUsd: 490, baseStorage: '512GB', storages: ['256GB', '512GB', '1TB'] },
  { id: 'xiaomi-14-pro', brand: 'Xiaomi', name: 'Xiaomi 14 Pro', year: 2024, baseValueUsd: 380, baseStorage: '256GB', storages: ['256GB', '512GB'] },
  { id: 'xiaomi-14', brand: 'Xiaomi', name: 'Xiaomi 14', year: 2024, baseValueUsd: 320, baseStorage: '256GB', storages: ['256GB', '512GB'] },
  { id: 'xiaomi-13-ultra', brand: 'Xiaomi', name: 'Xiaomi 13 Ultra', year: 2023, baseValueUsd: 360, baseStorage: '256GB', storages: ['256GB', '512GB'] },
  { id: 'xiaomi-13t-pro', brand: 'Xiaomi', name: 'Xiaomi 13T Pro', year: 2023, baseValueUsd: 260, baseStorage: '256GB', storages: ['256GB', '512GB'] },
  { id: 'redmi-note-13-pro-plus', brand: 'Xiaomi', name: 'Redmi Note 13 Pro+', year: 2024, baseValueUsd: 190, baseStorage: '256GB', storages: ['256GB', '512GB'], keywords: ['redmi'] },
  { id: 'redmi-note-12-pro', brand: 'Xiaomi', name: 'Redmi Note 12 Pro', year: 2023, baseValueUsd: 120, baseStorage: '128GB', storages: ['128GB', '256GB'], keywords: ['redmi'] },

  // Google
  { id: 'pixel-9-pro-xl', brand: 'Google', name: 'Pixel 9 Pro XL', year: 2024, baseValueUsd: 540, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB', '1TB'] },
  { id: 'pixel-9-pro', brand: 'Google', name: 'Pixel 9 Pro', year: 2024, baseValueUsd: 490, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB'] },
  { id: 'pixel-9', brand: 'Google', name: 'Pixel 9', year: 2024, baseValueUsd: 360, baseStorage: '128GB', storages: ['128GB', '256GB'] },
  { id: 'pixel-8-pro', brand: 'Google', name: 'Pixel 8 Pro', year: 2023, baseValueUsd: 350, baseStorage: '128GB', storages: ['128GB', '256GB', '512GB'] },
  { id: 'pixel-8', brand: 'Google', name: 'Pixel 8', year: 2023, baseValueUsd: 245, baseStorage: '128GB', storages: ['128GB', '256GB'] },

  // OnePlus
  { id: 'oneplus-13', brand: 'OnePlus', name: 'OnePlus 13', year: 2025, baseValueUsd: 520, baseStorage: '256GB', storages: ['256GB', '512GB'] },
  { id: 'oneplus-12', brand: 'OnePlus', name: 'OnePlus 12', year: 2024, baseValueUsd: 380, baseStorage: '256GB', storages: ['256GB', '512GB'] },
  { id: 'oneplus-11', brand: 'OnePlus', name: 'OnePlus 11', year: 2023, baseValueUsd: 255, baseStorage: '128GB', storages: ['128GB', '256GB'] },
];

export const TRADE_IN_CONDITIONS: readonly (TradeInOptionMeta<TradeInCondition> & {
  multiplier: number;
})[] = [
  {
    id: 'mint',
    multiplier: 1.0,
    labelEn: 'Like New',
    labelAr: 'كالجديد تماماً',
    descriptionEn: 'Zero scratches on screen or frame, looks unboxed.',
    descriptionAr: 'دون أي خدوش على الشاشة أو الإطار، بحالة ممتازة جداً.',
  },
  {
    id: 'good',
    multiplier: 0.84,
    labelEn: 'Good',
    labelAr: 'حالة جيدة',
    descriptionEn: 'Light micro-scratches visible up close; no cracks.',
    descriptionAr: 'خدوش سطحية خفيفة لا تُلاحظ بسهولة، دون أي كسور.',
  },
  {
    id: 'fair',
    multiplier: 0.65,
    labelEn: 'Fair',
    labelAr: 'حالة مقبولة',
    descriptionEn: 'Visible scuffs or frame dents; screen intact & usable.',
    descriptionAr: 'خدوش أو آثار استخدام واضحة على الهيكل مع شاشة سليمة.',
  },
  {
    id: 'damaged',
    multiplier: 0.36,
    labelEn: 'Damaged',
    labelAr: 'متضرر / مكسور',
    descriptionEn: 'Cracked glass, deep dents, or major wear needing repair.',
    descriptionAr: 'شاشة أو ظهر مكسور أو أضرار تحتاج إلى صيانة.',
  },
];

export const TRADE_IN_BATTERY_OPTIONS: readonly (TradeInOptionMeta<TradeInBatteryHealth> & {
  deltaRatio: number;
})[] = [
  {
    id: '90-100',
    deltaRatio: 0,
    labelEn: '90% – 100%',
    labelAr: '90% – 100%',
    descriptionEn: 'Strong battery health',
    descriptionAr: 'أداء بطارية ممتاز',
  },
  {
    id: '80-89',
    deltaRatio: -0.07,
    labelEn: '80% – 89%',
    labelAr: '80% – 89%',
    descriptionEn: 'Normal everyday wear',
    descriptionAr: 'استهلاك طبيعي',
  },
  {
    id: 'below-80',
    deltaRatio: -0.18,
    labelEn: 'Below 80%',
    labelAr: 'أقل من 80%',
    descriptionEn: 'Service recommended',
    descriptionAr: 'يُفضل استبدال البطارية',
  },
  {
    id: 'unknown',
    deltaRatio: -0.08,
    labelEn: 'Not sure',
    labelAr: 'غير متأكد',
    descriptionEn: 'Checked at inspection',
    descriptionAr: 'تُفحص عند التقييم',
  },
];

export const TRADE_IN_ISSUES: readonly (TradeInOptionMeta<TradeInIssueKey> & {
  deductionRatio: number;
  fixedFloorUsd: number;
})[] = [
  {
    id: 'screen',
    deductionRatio: 0.24,
    fixedFloorUsd: 35,
    labelEn: 'Screen / Display defect',
    labelAr: 'مشكلة في الشاشة / اللمس',
    descriptionEn: 'Dead pixels, burn-in, lines, or touch lag',
    descriptionAr: 'خطوط، حرق شاشة، أو ضعف استجابة اللمس',
  },
  {
    id: 'cameras',
    deductionRatio: 0.14,
    fixedFloorUsd: 25,
    labelEn: 'Camera or lens issue',
    labelAr: 'خلل في الكاميرا أو العدسة',
    descriptionEn: 'Blurry focus, cracked lens glass, or shaking',
    descriptionAr: 'ضبابية التركيز، كسر العدسة، أو اهتزاز الصورة',
  },
  {
    id: 'backGlass',
    deductionRatio: 0.11,
    fixedFloorUsd: 20,
    labelEn: 'Cracked back glass',
    labelAr: 'كسر في الزجاج الخلفي',
    descriptionEn: 'Shattered rear glass or bent frame',
    descriptionAr: 'زجاج خلفي مكسور أو انحناء خفيف بالإطار',
  },
  {
    id: 'charging',
    deductionRatio: 0.1,
    fixedFloorUsd: 18,
    labelEn: 'Charging port / Buttons',
    labelAr: 'منفذ الشحن أو الأزرار',
    descriptionEn: 'Loose USB-C/Lightning port or sticky keys',
    descriptionAr: 'ضعف توصيل الشحن أو تعليق في الأزرار',
  },
  {
    id: 'biometrics',
    deductionRatio: 0.18,
    fixedFloorUsd: 30,
    labelEn: 'Face ID / Fingerprint issue',
    labelAr: 'عطل Face ID أو البصمة',
    descriptionEn: 'Biometric unlock not working reliably',
    descriptionAr: 'ميزة فتح القفل بالوجه أو البصمة لا تعمل',
  },
  {
    id: 'carrierLocked',
    deductionRatio: 0.22,
    fixedFloorUsd: 35,
    labelEn: 'Carrier / SIM locked',
    labelAr: 'مقفل على شبكة محددة',
    descriptionEn: 'Not factory unlocked for Alfa / Touch SIMs',
    descriptionAr: 'غير مفتوح رسمياً لشرائح ألفا وتوتش',
  },
];

const STORAGE_RANK: Record<TradeInStorage, number> = {
  '64GB': 0,
  '128GB': 1,
  '256GB': 2,
  '512GB': 3,
  '1TB': 4,
};

const STORAGE_STEP_USD = 45;
const BOX_BONUS_USD = 20;
const MINIMUM_TRADE_IN_USD = 25;
const RECYCLE_THRESHOLD_USD = 35;

export function filterTradeInDevices(params: {
  brand: TradeInBrand;
  query?: string;
}): TradeInDeviceModel[] {
  if (params.brand === 'Other') return [];
  const normQuery = (params.query || '').trim().toLowerCase();
  return TRADE_IN_DEVICES.filter((device) => {
    if (device.brand !== params.brand) return false;
    if (!normQuery) return true;
    const haystack = [device.name, device.brand, String(device.year), ...(device.keywords || [])]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normQuery);
  }).sort((a, b) => b.year - a.year || b.baseValueUsd - a.baseValueUsd);
}

export function findTradeInDeviceById(deviceId: string | null): TradeInDeviceModel | null {
  if (!deviceId) return null;
  return TRADE_IN_DEVICES.find((d) => d.id === deviceId) || null;
}

export function getDefaultStorageForDevice(device: TradeInDeviceModel | null): TradeInStorage {
  if (!device) return '128GB';
  return device.baseStorage;
}

/**
 * Pure trade-in valuation calculator producing an itemized breakdown, USD range, and LBP equivalents.
 */
export function calculateTradeInEstimate(
  input: TradeInEstimateInput,
  lbpRate: number = 89500
): TradeInEstimateResult {
  const safeRate = Number.isFinite(lbpRate) && lbpRate > 0 ? lbpRate : 89500;
  const device = findTradeInDeviceById(input.deviceId);
  const isCustom = !device || input.brand === 'Other';

  const customName = (input.customDeviceName || '').trim();
  const deviceLabel = isCustom
    ? customName || 'Custom Smartphone'
    : `${device.brand} ${device.name}`;

  const rawBase = isCustom
    ? Math.max(40, Math.min(2000, Math.round(Number(input.customEstimatedValueUsd) || 220)))
    : device.baseValueUsd;

  const baseStorage: TradeInStorage = device ? device.baseStorage : '128GB';
  const effectiveStorage: TradeInStorage =
    device && !device.storages.includes(input.storage) ? device.baseStorage : input.storage;

  // 1. Storage tier adjustment
  const storageDiffSteps = STORAGE_RANK[effectiveStorage] - STORAGE_RANK[baseStorage];
  const storageAdjustment =
    isCustom
      ? Math.round(storageDiffSteps * 30)
      : Math.round(
          storageDiffSteps *
            Math.max(25, Math.min(STORAGE_STEP_USD, Math.round(rawBase * 0.09)))
        );
  const afterStorage = Math.max(40, rawBase + storageAdjustment);

  // 2. Physical condition multiplier
  const conditionMeta =
    TRADE_IN_CONDITIONS.find((c) => c.id === input.condition) || TRADE_IN_CONDITIONS[1];
  const afterCondition = Math.round(afterStorage * conditionMeta.multiplier);
  const conditionDelta = afterCondition - afterStorage;

  // 3. Battery health adjustment (scaled against post-condition base)
  const batteryMeta =
    TRADE_IN_BATTERY_OPTIONS.find((b) => b.id === input.batteryHealth) ||
    TRADE_IN_BATTERY_OPTIONS[0];
  const batteryDelta =
    batteryMeta.deltaRatio === 0 ? 0 : -Math.max(10, Math.round(afterCondition * Math.abs(batteryMeta.deltaRatio)));

  // 4. Functional / cosmetic issue deductions (capped softly so math remains realistic)
  const uniqueIssues = Array.from(new Set(input.issues));
  const rawIssueDeduction = uniqueIssues.reduce((sum, issueKey) => {
    const meta = TRADE_IN_ISSUES.find((i) => i.id === issueKey);
    if (!meta) return sum;
    const proportional = Math.round(afterStorage * meta.deductionRatio);
    return sum + Math.max(meta.fixedFloorUsd, proportional);
  }, 0);
  // Prevent runaway deduction beyond 88% of post-condition value when multiple issues overlap
  const issueDeduction =
    uniqueIssues.length > 0
      ? -Math.min(rawIssueDeduction, Math.round(afterCondition * 0.88))
      : 0;

  // 5. Original box & charger bonus
  const boxBonus =
    input.hasOriginalBox && input.condition !== 'damaged' && uniqueIssues.length < 3
      ? Math.min(BOX_BONUS_USD, Math.max(10, Math.round(afterStorage * 0.04)))
      : 0;

  const rawFinal = afterCondition + batteryDelta + issueDeduction + boxBonus;
  const isMinimumFloor = rawFinal <= MINIMUM_TRADE_IN_USD;
  const midValueUsd = Math.max(MINIMUM_TRADE_IN_USD, Math.round(rawFinal / 5) * 5);

  const spread = Math.max(10, Math.round((midValueUsd * 0.07) / 5) * 5);
  const lowValueUsd = Math.max(MINIMUM_TRADE_IN_USD, midValueUsd - spread);
  const highValueUsd = midValueUsd + spread;

  const isRecycleOnly =
    midValueUsd <= RECYCLE_THRESHOLD_USD ||
    (input.condition === 'damaged' && uniqueIssues.length >= 3);

  const adjustments: TradeInAdjustmentLine[] = [
    {
      key: 'base',
      labelEn: 'Market benchmark',
      labelAr: 'القيمة المرجعية للسوق',
      detailEn: `${deviceLabel} · ${baseStorage}`,
      detailAr: `${deviceLabel} · ${baseStorage}`,
      amountUsd: rawBase,
    },
  ];

  if (storageAdjustment !== 0) {
    adjustments.push({
      key: 'storage',
      labelEn: 'Storage capacity',
      labelAr: 'سعة التخزين',
      detailEn: `${effectiveStorage}`,
      detailAr: `${effectiveStorage}`,
      amountUsd: storageAdjustment,
    });
  }

  adjustments.push({
    key: 'condition',
    labelEn: 'Cosmetic condition',
    labelAr: 'الحالة الخارجية',
    detailEn: conditionMeta.labelEn,
    detailAr: conditionMeta.labelAr,
    amountUsd: conditionDelta,
  });

  if (batteryDelta !== 0) {
    adjustments.push({
      key: 'battery',
      labelEn: 'Battery health',
      labelAr: 'صحة البطارية',
      detailEn: batteryMeta.labelEn,
      detailAr: batteryMeta.labelAr,
      amountUsd: batteryDelta,
    });
  }

  if (issueDeduction !== 0) {
    adjustments.push({
      key: 'issues',
      labelEn: 'Functional checks',
      labelAr: 'ملاحظات الفحص الوظيفي',
      detailEn: `${uniqueIssues.length} ${uniqueIssues.length === 1 ? 'issue' : 'issues'}`,
      detailAr: `${uniqueIssues.length} ${uniqueIssues.length === 1 ? 'ملاحظة' : 'ملاحظات'}`,
      amountUsd: issueDeduction,
    });
  }

  if (boxBonus > 0) {
    adjustments.push({
      key: 'box',
      labelEn: 'Original box & charger',
      labelAr: 'العلبة والشاحن الأصلي',
      amountUsd: boxBonus,
    });
  }

  const lowValueLbp = convertUsdToLbp(lowValueUsd, safeRate);
  const midValueLbp = convertUsdToLbp(midValueUsd, safeRate);
  const highValueLbp = convertUsdToLbp(highValueUsd, safeRate);

  const gradeLabelEn = isRecycleOnly
    ? 'Inspection / Parts Grade'
    : input.condition === 'mint' && uniqueIssues.length === 0
      ? 'Grade A+ · Flagship Ready'
      : input.condition === 'good' && uniqueIssues.length <= 1
        ? 'Grade A · Retail Ready'
        : input.condition === 'fair' && uniqueIssues.length <= 1
          ? 'Grade B · Refurbish'
          : 'Grade C · Repair Needed';

  const gradeLabelAr = isRecycleOnly
    ? 'تقييم للقطع أو الفحص المباشر'
    : input.condition === 'mint' && uniqueIssues.length === 0
      ? 'درجة A+ · بحالة ممتازة'
      : input.condition === 'good' && uniqueIssues.length <= 1
        ? 'درجة A · حالة جيدة جداً'
        : input.condition === 'fair' && uniqueIssues.length <= 1
          ? 'درجة B · يحتاج تجديد بسيط'
          : 'درجة C · يحتاج صيانة';

  const formattedRangeUsd =
    lowValueUsd === highValueUsd
      ? `$${formatUsdAmount(midValueUsd)}`
      : `$${formatUsdAmount(lowValueUsd)} – $${formatUsdAmount(highValueUsd)}`;

  const formattedRangeLbp =
    lowValueLbp === highValueLbp
      ? `${formatLbpNumber(midValueLbp)} L.L.`
      : `${formatLbpNumber(lowValueLbp)} – ${formatLbpNumber(highValueLbp)} L.L.`;

  return {
    deviceLabel,
    baseValueUsd: rawBase,
    midValueUsd,
    lowValueUsd,
    highValueUsd,
    midValueLbp,
    lowValueLbp,
    highValueLbp,
    formattedRangeUsd,
    formattedMidUsd: `$${formatUsdAmount(midValueUsd)}`,
    formattedRangeLbp,
    gradeLabelEn,
    gradeLabelAr,
    isMinimumFloor,
    isRecycleOnly,
    adjustments,
    lbpRateUsed: safeRate,
  };
}

/**
 * Computes net balance payable towards a chosen upgrade device.
 */
export function calculateUpgradeSummary(params: {
  upgradePriceUsd: number;
  estimate: TradeInEstimateResult;
  lbpRate?: number;
}): TradeInUpgradeSummary {
  const safeRate =
    typeof params.lbpRate === 'number' && Number.isFinite(params.lbpRate) && params.lbpRate > 0
      ? params.lbpRate
      : params.estimate.lbpRateUsed;
  const upgradePriceUsd = Math.max(0, Number(params.upgradePriceUsd) || 0);

  const netBalanceMidUsd = Math.max(0, upgradePriceUsd - params.estimate.midValueUsd);
  const netBalanceLowUsd = Math.max(0, upgradePriceUsd - params.estimate.highValueUsd);
  const netBalanceHighUsd = Math.max(0, upgradePriceUsd - params.estimate.lowValueUsd);
  const storeCreditUsd = Math.max(0, params.estimate.midValueUsd - upgradePriceUsd);

  const upgradePriceLbp = convertUsdToLbp(upgradePriceUsd, safeRate);
  const netBalanceMidLbp = convertUsdToLbp(netBalanceMidUsd, safeRate);
  const storeCreditLbp = convertUsdToLbp(storeCreditUsd, safeRate);

  const isFullyCovered = upgradePriceUsd > 0 && params.estimate.midValueUsd >= upgradePriceUsd;
  const savingsPercent =
    upgradePriceUsd > 0
      ? Math.min(100, Math.round((params.estimate.midValueUsd / upgradePriceUsd) * 100))
      : 0;

  const formattedNetBalanceRangeUsd =
    netBalanceLowUsd === netBalanceHighUsd
      ? `$${formatUsdAmount(netBalanceMidUsd)}`
      : `$${formatUsdAmount(netBalanceLowUsd)} – $${formatUsdAmount(netBalanceHighUsd)}`;

  return {
    upgradePriceUsd,
    upgradePriceLbp,
    netBalanceMidUsd,
    netBalanceLowUsd,
    netBalanceHighUsd,
    netBalanceMidLbp,
    storeCreditUsd,
    storeCreditLbp,
    isFullyCovered,
    savingsPercent,
    formattedUpgradePriceUsd: `$${formatUsdAmount(upgradePriceUsd)}`,
    formattedNetBalanceUsd: `$${formatUsdAmount(netBalanceMidUsd)}`,
    formattedNetBalanceRangeUsd,
    formattedNetBalanceLbp: `${formatLbpNumber(netBalanceMidLbp)} L.L.`,
    formattedStoreCreditUsd: `$${formatUsdAmount(storeCreditUsd)}`,
    formattedStoreCreditLbp: `${formatLbpNumber(storeCreditLbp)} L.L.`,
  };
}

/**
 * Selects eligible in-stock upgrade smartphones from live storefront products.
 * Falls back gracefully to higher-value in-stock electronics if the cached catalog has few phones.
 */
export function filterEligibleUpgradePhones(
  products: Product[],
  lbpRate: number = 89500,
  searchQuery?: string
): UpgradePhoneOption[] {
  const safeList = Array.isArray(products) ? products : [];
  const inStock = safeList.filter(
    (p) =>
      p &&
      p.isPublished !== false &&
      Number(p.stock) > 0 &&
      Number.isFinite(Number(p.price)) &&
      Number(p.price) > 0
  );

  const excludeRegex =
    /\b(headphone|headphones|headset|earbud|earbuds|airpod|airpods|earphone|earphones|speaker|speakers|vacuum|robot|cleaner|charger|adapter|cable|power\s*bank|bag|backpack|crossbody|case|cover|protector|stand|holder|mount|keyboard|mouse|desk|pump|tracker|watch|smartwatch|laptop|macbook|notebook|ipad|tablet|camera|projector|microphone|mic|router|hub|dock)\b/i;
  const phoneCategoryRegex = /\b(phone|phones|smartphone|smartphones|mobile|mobiles)\b|هاتف|هواتف|موبايل/i;
  const phoneTitleRegex = /\b(iphone|galaxy\s*(s|z|a|note|m|f)\d|redmi\s*note|redmi\s*\d|pixel\s*\d|oneplus\s*\d|oppo\s*(reno|find|a\d)|tecno\s*(spark|camon|pova)|infinix|poco|doogee\s*s\d|xiaomi\s*1[2-9])/i;

  const phones = inStock.filter((p) => {
    const catText = `${p.category || ''} ${p.subcategory || ''}`;
    const nameText = `${p.name || ''} ${p.nameAr || ''}`;
    if (excludeRegex.test(catText) || excludeRegex.test(nameText)) {
      return false;
    }
    return phoneCategoryRegex.test(catText) || phoneTitleRegex.test(nameText);
  });

  const pool = phones.length >= 2 ? phones : inStock.filter((p) => !excludeRegex.test(`${p.category || ''} ${p.name || ''}`));
  const q = (searchQuery || '').trim().toLowerCase();

  return pool
    .filter((p) => {
      if (!q) return true;
      const hay = `${p.name || ''} ${p.nameAr || ''} ${p.brand || ''} ${p.category || ''}`.toLowerCase();
      return hay.includes(q);
    })
    .map((p) => {
      const pricing = computeProductPricingMetrics(p);
      const rawImg = Array.isArray(p.images) ? p.images[0] : '';
      const imageUrl =
        resolveFullResolutionImageUrl(rawImg) ||
        getLocalProductFallbackByCategory(p.category);
      const firstVariant =
        Array.isArray(p.variants) && p.variants.length > 0 ? p.variants[0]?.name || null : null;
      const lbpVal = convertUsdToLbp(pricing.salePrice, lbpRate);

      return {
        id: p.id,
        title: p.name,
        titleAr: p.nameAr || p.name,
        brand: (p.brand || p.category || 'ON ALAA').trim(),
        imageUrl,
        priceUsd: pricing.salePrice,
        originalPriceUsd: pricing.regularPrice,
        stock: Math.max(0, Math.round(Number(p.stock) || 0)),
        formattedPriceUsd: `$${formatUsdAmount(pricing.salePrice)}`,
        formattedPriceLbp: `${formatLbpNumber(lbpVal)} L.L.`,
        variantSummary: firstVariant,
      };
    })
    .sort((a, b) => b.priceUsd - a.priceUsd);
}

/**
 * Generates clean shareable text summary for Clipboard copy and WhatsApp quote locking.
 */
export function buildTradeInShareText(params: {
  input: TradeInEstimateInput;
  estimate: TradeInEstimateResult;
  upgradeDeviceName?: string | null;
  upgradePriceUsd?: number | null;
  lang: Language;
}): string {
  const { input, estimate, upgradeDeviceName, upgradePriceUsd, lang } = params;
  const condMeta =
    TRADE_IN_CONDITIONS.find((c) => c.id === input.condition) || TRADE_IN_CONDITIONS[1];
  const battMeta =
    TRADE_IN_BATTERY_OPTIONS.find((b) => b.id === input.batteryHealth) ||
    TRADE_IN_BATTERY_OPTIONS[0];
  const issueNames = input.issues
    .map((key) => {
      const found = TRADE_IN_ISSUES.find((i) => i.id === key);
      return found ? (lang === 'ar' ? found.labelAr : found.labelEn) : null;
    })
    .filter(Boolean) as string[];

  const hasUpgrade = Boolean(upgradeDeviceName && upgradePriceUsd && upgradePriceUsd > 0);
  const upgradeSummary = hasUpgrade
    ? calculateUpgradeSummary({
        upgradePriceUsd: upgradePriceUsd as number,
        estimate,
      })
    : null;

  if (lang === 'ar') {
    const lines = [
      'مرحباً ON ALAA STORE، أود تثبيت تقدير استبدال هاتفي:',
      `• الجهاز الحالي: ${estimate.deviceLabel} (${input.storage})`,
      `• الحالة: ${condMeta.labelAr} | البطارية: ${battMeta.labelAr}`,
      `• العلبة والشاحن الأصلي: ${input.hasOriginalBox ? 'نعم' : 'لا'}`,
      issueNames.length > 0 ? `• الملاحظات: ${issueNames.join('، ')}` : '• الملاحظات: لا يوجد أعطال',
      `• القيمة التقديرية: ${estimate.formattedRangeUsd} (متوسط ${estimate.formattedMidUsd})`,
    ];
    if (upgradeSummary && upgradeDeviceName) {
      lines.push(`• الترقية المطلوبة: ${upgradeDeviceName} (${upgradeSummary.formattedUpgradePriceUsd})`);
      if (upgradeSummary.isFullyCovered) {
        lines.push(`• الرصيد المتبقي لك: ${upgradeSummary.formattedStoreCreditUsd} (الفرق مغطى بالكامل)`);
      } else {
        lines.push(`• الفرق التقديري للدفع: ${upgradeSummary.formattedNetBalanceRangeUsd}`);
      }
    }
    return lines.join('\n');
  }

  const lines = [
    'Hello ON ALAA STORE, I would like to confirm my phone trade-in quote:',
    `• Current device: ${estimate.deviceLabel} (${input.storage})`,
    `• Condition: ${condMeta.labelEn} | Battery: ${battMeta.labelEn}`,
    `• Original box & charger: ${input.hasOriginalBox ? 'Yes' : 'No'}`,
    issueNames.length > 0 ? `• Reported issues: ${issueNames.join(', ')}` : '• Reported issues: None',
    `• Estimated trade-in value: ${estimate.formattedRangeUsd} (midpoint ${estimate.formattedMidUsd})`,
  ];
  if (upgradeSummary && upgradeDeviceName) {
    lines.push(`• Upgrade target: ${upgradeDeviceName} (${upgradeSummary.formattedUpgradePriceUsd})`);
    if (upgradeSummary.isFullyCovered) {
      lines.push(`• Estimated store credit left: ${upgradeSummary.formattedStoreCreditUsd} ($0 due)`);
    } else {
      lines.push(`• Estimated balance to pay: ${upgradeSummary.formattedNetBalanceRangeUsd}`);
    }
  }
  return lines.join('\n');
}

export function normalizeLebanonWhatsAppNumber(raw?: string | null): string {
  const digits = String(raw || '96170773067').replace(/\D/g, '');
  if (!digits) return '96170773067';
  if (digits.startsWith('961')) return digits;
  if (digits.startsWith('0')) return `961${digits.slice(1)}`;
  return `961${digits}`;
}

export function buildTradeInWhatsAppUrl(params: {
  input: TradeInEstimateInput;
  estimate: TradeInEstimateResult;
  upgradeDeviceName?: string | null;
  upgradePriceUsd?: number | null;
  lang: Language;
  whatsappNumber?: string | null;
}): string {
  const waNum = normalizeLebanonWhatsAppNumber(params.whatsappNumber);
  const text = buildTradeInShareText(params);
  return `https://wa.me/${waNum}?text=${encodeURIComponent(text)}`;
}
