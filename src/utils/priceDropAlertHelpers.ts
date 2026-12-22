import { Product } from '../types';
import {
  isValidEmailFormat,
  NewsletterValidationResult,
  normalizeEmail,
} from './newsletterHelpers';

export interface PriceDropAlertPayload {
  id: string;
  productId: string;
  productName: string;
  productNameAr?: string;
  productBrand?: string;
  productSku?: string;
  variantId?: string;
  variantLabel?: string;
  productImage?: string;
  subscribedPrice: number;
  email: string;
  lang: 'en' | 'ar';
  status: 'pending' | 'notified';
  source: string;
  createdAt: string;
  notifiedAt?: string;
}

export interface PriceDropAlertProductContext {
  product: Product;
  activePrice?: number;
  selectedVariantId?: string;
  selectedVariantLabel?: string;
  activeSku?: string;
  activeImageUrl?: string;
}

export function sanitizePriceDropIdSegment(value: string, maxLength = 60): string {
  const cleaned = (typeof value === 'string' ? value : '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, Math.max(1, maxLength));
  return cleaned || 'item';
}

export function buildPriceDropAlertDocId(productId: string, email: string): string {
  const cleanProductId = sanitizePriceDropIdSegment(productId, 48);
  const cleanEmail = sanitizePriceDropIdSegment(normalizeEmail(email), 78);
  return `${cleanProductId}__${cleanEmail}`.slice(0, 128);
}

export function validatePriceDropEmail(email: string): NewsletterValidationResult {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail) {
    return {
      valid: false,
      normalizedEmail,
      errorEn: 'Please enter your email address to receive price drop alerts.',
      errorAr: 'يرجى إدخال بريدك الإلكتروني لتلقي تنبيهات انخفاض السعر.',
    };
  }

  if (!isValidEmailFormat(normalizedEmail)) {
    return {
      valid: false,
      normalizedEmail,
      errorEn: 'Please enter a valid email address (e.g. name@domain.com).',
      errorAr: 'يرجى إدخال بريد إلكتروني صحيح (مثال: name@domain.com).',
    };
  }

  return {
    valid: true,
    normalizedEmail,
  };
}

export function normalizeSubscribedPrice(price: unknown): number {
  const numeric = typeof price === 'number' ? price : Number(price);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return 0;
  }
  const clamped = Math.min(1000000, numeric);
  return Math.round(clamped * 100) / 100;
}

export function formatPriceDropUsd(price: number): string {
  const normalized = normalizeSubscribedPrice(price);
  const hasDecimals = Math.round((normalized % 1) * 100) !== 0;
  return hasDecimals
    ? `$${normalized.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `$${Math.round(normalized).toLocaleString('en-US')}`;
}

export function formatVariantSummary(options: {
  selectedColor?: string;
  selectedCapacity?: string;
  variantName?: string;
}): string | undefined {
  const parts: string[] = [];
  if (options.selectedColor && options.selectedColor.trim()) {
    parts.push(options.selectedColor.trim());
  }
  if (options.selectedCapacity && options.selectedCapacity.trim()) {
    parts.push(options.selectedCapacity.trim());
  }
  if (parts.length === 0 && options.variantName && options.variantName.trim()) {
    parts.push(options.variantName.trim());
  }
  if (parts.length === 0) return undefined;
  return parts.join(' · ').slice(0, 128);
}

export function resolveSafePriceDropImageUrl(
  candidates: Array<string | undefined | null>
): string | undefined {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const trimmed = candidate.trim();
    if (!trimmed) continue;
    if (trimmed.toLowerCase().startsWith('data:')) continue;
    if (trimmed.length > 1024) continue;
    return trimmed;
  }
  return undefined;
}

export function buildPriceDropAlertPayload(params: {
  product: Product;
  email: string;
  lang?: 'en' | 'ar';
  activePrice?: number;
  selectedVariantId?: string;
  selectedVariantLabel?: string;
  activeSku?: string;
  activeImageUrl?: string;
  source?: string;
  createdAt?: string;
}): PriceDropAlertPayload {
  const cleanEmail = normalizeEmail(params.email).slice(0, 128);
  const cleanProductId = sanitizePriceDropIdSegment(params.product.id || 'product', 128);
  const safeLang: 'en' | 'ar' = params.lang === 'ar' ? 'ar' : 'en';
  const cleanSource = (
    typeof params.source === 'string' && params.source.trim()
      ? params.source.trim()
      : 'product_page'
  ).slice(0, 64);
  const cleanCreatedAt = (
    typeof params.createdAt === 'string' && params.createdAt.trim()
      ? params.createdAt.trim()
      : new Date().toISOString()
  ).slice(0, 64);

  const rawPrice =
    params.activePrice !== undefined ? params.activePrice : params.product.price;
  const subscribedPrice = normalizeSubscribedPrice(rawPrice);

  const productName =
    (typeof params.product.name === 'string' && params.product.name.trim()
      ? params.product.name.trim()
      : cleanProductId
    ).slice(0, 255);

  const payload: PriceDropAlertPayload = {
    id: buildPriceDropAlertDocId(cleanProductId, cleanEmail),
    productId: cleanProductId,
    productName,
    subscribedPrice,
    email: cleanEmail,
    lang: safeLang,
    status: 'pending',
    source: cleanSource,
    createdAt: cleanCreatedAt,
  };

  if (typeof params.product.nameAr === 'string' && params.product.nameAr.trim()) {
    payload.productNameAr = params.product.nameAr.trim().slice(0, 255);
  }
  if (typeof params.product.brand === 'string' && params.product.brand.trim()) {
    payload.productBrand = params.product.brand.trim().slice(0, 64);
  }
  const skuCandidate =
    typeof params.activeSku === 'string' && params.activeSku.trim()
      ? params.activeSku.trim()
      : typeof params.product.sku === 'string' && params.product.sku.trim()
      ? params.product.sku.trim()
      : '';
  if (skuCandidate) {
    payload.productSku = skuCandidate.slice(0, 64);
  }
  if (typeof params.selectedVariantId === 'string' && params.selectedVariantId.trim()) {
    payload.variantId = sanitizePriceDropIdSegment(params.selectedVariantId, 128);
  }
  if (typeof params.selectedVariantLabel === 'string' && params.selectedVariantLabel.trim()) {
    payload.variantLabel = params.selectedVariantLabel.trim().slice(0, 128);
  }

  const safeImage = resolveSafePriceDropImageUrl([
    params.activeImageUrl,
    ...(Array.isArray(params.product.images) ? params.product.images : []),
  ]);
  if (safeImage) {
    payload.productImage = safeImage;
  }

  return payload;
}

export function formatPriceDropConfirmation(params: {
  email: string;
  productName: string;
  subscribedPrice: number;
  alreadySubscribed?: boolean;
}): { messageEn: string; messageAr: string } {
  const cleanEmail = normalizeEmail(params.email);
  const priceLabel = formatPriceDropUsd(params.subscribedPrice);

  if (params.alreadySubscribed) {
    return {
      messageEn: `You are already tracking ${params.productName} with ${cleanEmail} for drops below ${priceLabel}.`,
      messageAr: `تم تسجيل بريدك (${cleanEmail}) مسبقاً لتنبيهات انخفاض سعر ${params.productName} عن ${priceLabel}.`,
    };
  }

  return {
    messageEn: `Price alert active for ${cleanEmail}. We will email you as soon as this drops below ${priceLabel}.`,
    messageAr: `تم تفعيل تنبيه السعر للبريد ${cleanEmail}. سنراسلك فور انخفاض السعر عن ${priceLabel}.`,
  };
}
