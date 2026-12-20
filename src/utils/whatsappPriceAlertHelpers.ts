import { Product } from '../types';
import {
  normalizeSubscribedPrice,
  resolveSafePriceDropImageUrl,
  sanitizePriceDropIdSegment,
  formatPriceDropUsd,
} from './priceDropAlertHelpers';

export const WHATSAPP_PRICE_ALERTS_COLLECTION = 'whatsapp_price_alerts';

export interface WhatsAppPriceDropAlertPayload {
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
  targetPrice?: number;
  discountThresholdPercent?: number;
  whatsappPhone: string;
  customerName?: string;
  channel: 'whatsapp';
  lang: 'en' | 'ar';
  status: 'pending' | 'notified';
  source: string;
  createdAt: string;
  notifiedAt?: string;
}

export interface WhatsAppPhoneValidationResult {
  valid: boolean;
  normalizedPhone: string;
  e164Digits: string;
  errorEn?: string;
  errorAr?: string;
}

/**
 * Validates and normalizes Lebanese and international WhatsApp phone numbers.
 */
export function validateWhatsAppAlertPhone(rawPhone: string): WhatsAppPhoneValidationResult {
  const trimmed = (typeof rawPhone === 'string' ? rawPhone : '').trim();
  if (!trimmed) {
    return {
      valid: false,
      normalizedPhone: '',
      e164Digits: '',
      errorEn: 'Please enter your WhatsApp phone number to receive sale alerts.',
      errorAr: 'يرجى إدخال رقم واتساب لتلقي تنبيهات التخفيضات.',
    };
  }

  // Reject alphabetic or clearly invalid characters
  if (/[^0-9+\s()-]/.test(trimmed)) {
    return {
      valid: false,
      normalizedPhone: trimmed,
      e164Digits: '',
      errorEn: 'Phone number may only contain digits, +, spaces, hyphens, or parentheses.',
      errorAr: 'يمكن أن يحتوي رقم الهاتف على أرقام وعلامة + ومسافات فقط.',
    };
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return {
      valid: false,
      normalizedPhone: trimmed,
      e164Digits: digits,
      errorEn: 'Please enter a valid WhatsApp number (e.g. +961 70 773 067 or 70 773 067).',
      errorAr: 'يرجى إدخال رقم واتساب صحيح (مثال: 067 773 70 961+ أو 70 773 067).',
    };
  }

  let normalizedPhone = '';
  let e164Digits = digits;

  if (digits.startsWith('961') && (digits.length === 10 || digits.length === 11)) {
    const local = digits.slice(3);
    normalizedPhone =
      local.length === 7
        ? `+961 ${local.slice(0, 1)} ${local.slice(1, 4)} ${local.slice(4)}`
        : `+961 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`;
    e164Digits = digits;
  } else if (digits.startsWith('0') && digits.length === 8) {
    const local = digits.slice(1);
    normalizedPhone = `+961 ${local.slice(0, 1)} ${local.slice(1, 4)} ${local.slice(4)}`;
    e164Digits = `961${local}`;
  } else if (digits.length === 8 && !trimmed.startsWith('+')) {
    normalizedPhone = `+961 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
    e164Digits = `961${digits}`;
  } else if (digits.length === 7 && !trimmed.startsWith('+')) {
    normalizedPhone = `+961 ${digits.slice(0, 1)} ${digits.slice(1, 4)} ${digits.slice(4)}`;
    e164Digits = `961${digits}`;
  } else {
    normalizedPhone = `+${digits}`;
    e164Digits = digits;
  }

  if (normalizedPhone.length > 32) {
    return {
      valid: false,
      normalizedPhone: normalizedPhone.slice(0, 32),
      e164Digits,
      errorEn: 'Phone number is too long.',
      errorAr: 'رقم الهاتف طويل جداً.',
    };
  }

  return {
    valid: true,
    normalizedPhone,
    e164Digits,
  };
}

export function buildWhatsAppPriceAlertDocId(productId: string, normalizedPhone: string): string {
  const cleanProductId = sanitizePriceDropIdSegment(productId, 60);
  const phoneDigits = (normalizedPhone || '').replace(/\D/g, '').slice(0, 20) || 'phone';
  return `wa_${cleanProductId}__${phoneDigits}`.slice(0, 128);
}

/**
 * Computes a clean USD target price from an active price and discount percentage (e.g. 10 -> 10% off).
 */
export function computeTargetPriceFromPercent(activePrice: number, discountPercent: number): number {
  const base = normalizeSubscribedPrice(activePrice);
  if (base <= 0) return 0;
  const pct = Math.max(0, Math.min(90, Number(discountPercent) || 0));
  if (pct === 0) return base;
  const discounted = base * (1 - pct / 100);
  return Math.max(0, Math.round(discounted * 100) / 100);
}

export function buildWhatsAppPriceAlertPayload(params: {
  product: Product;
  whatsappPhone: string;
  customerName?: string;
  lang?: 'en' | 'ar';
  activePrice?: number;
  targetPrice?: number;
  discountThresholdPercent?: number;
  selectedVariantId?: string;
  selectedVariantLabel?: string;
  activeSku?: string;
  activeImageUrl?: string;
  source?: string;
  createdAt?: string;
}): WhatsAppPriceDropAlertPayload {
  const cleanProductId = sanitizePriceDropIdSegment(params.product.id || 'product', 128);
  const safeLang: 'en' | 'ar' = params.lang === 'ar' ? 'ar' : 'en';
  const cleanPhone = params.whatsappPhone.trim().slice(0, 32);
  const cleanSource = (
    typeof params.source === 'string' && params.source.trim()
      ? params.source.trim()
      : 'product_page_modal'
  ).slice(0, 64);
  const cleanCreatedAt = (
    typeof params.createdAt === 'string' && params.createdAt.trim()
      ? params.createdAt.trim()
      : new Date().toISOString()
  ).slice(0, 64);

  const rawPrice =
    params.activePrice !== undefined ? params.activePrice : params.product.price;
  const subscribedPrice = normalizeSubscribedPrice(rawPrice);

  const productName = (
    typeof params.product.name === 'string' && params.product.name.trim()
      ? params.product.name.trim()
      : cleanProductId
  ).slice(0, 255);

  const payload: WhatsAppPriceDropAlertPayload = {
    id: buildWhatsAppPriceAlertDocId(cleanProductId, cleanPhone),
    productId: cleanProductId,
    productName,
    subscribedPrice,
    whatsappPhone: cleanPhone,
    channel: 'whatsapp',
    lang: safeLang,
    status: 'pending',
    source: cleanSource,
    createdAt: cleanCreatedAt,
  };

  if (typeof params.targetPrice === 'number' && Number.isFinite(params.targetPrice) && params.targetPrice > 0) {
    payload.targetPrice = normalizeSubscribedPrice(params.targetPrice);
  }
  if (
    typeof params.discountThresholdPercent === 'number' &&
    Number.isFinite(params.discountThresholdPercent) &&
    params.discountThresholdPercent > 0 &&
    params.discountThresholdPercent <= 90
  ) {
    payload.discountThresholdPercent = Math.round(params.discountThresholdPercent);
  }
  if (typeof params.customerName === 'string' && params.customerName.trim()) {
    payload.customerName = params.customerName.trim().slice(0, 120);
  }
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

/**
 * Generates a direct pre-filled WhatsApp URL allowing customers to confirm their sale alert opt-in with the store.
 */
export function buildWhatsAppOptInUrl(
  storeWhatsapp: string | undefined,
  payload: Pick<
    WhatsAppPriceDropAlertPayload,
    | 'productName'
    | 'productNameAr'
    | 'productSku'
    | 'variantLabel'
    | 'subscribedPrice'
    | 'targetPrice'
    | 'whatsappPhone'
    | 'customerName'
  >,
  lang: 'en' | 'ar' = 'en'
): string {
  const digits = (storeWhatsapp || '96170773067').replace(/\D/g, '');
  const targetStoreNumber = digits.startsWith('961')
    ? digits
    : digits.startsWith('0')
    ? `961${digits.slice(1)}`
    : digits.length >= 7 && digits.length <= 8
    ? `961${digits}`
    : digits || '96170773067';

  const currentPrice = formatPriceDropUsd(payload.subscribedPrice);
  const triggerPrice = payload.targetPrice ? formatPriceDropUsd(payload.targetPrice) : null;
  const variantSuffix = payload.variantLabel ? ` (${payload.variantLabel})` : '';
  const skuSuffix = payload.productSku ? ` [SKU: ${payload.productSku}]` : '';

  const text =
    lang === 'ar'
      ? `مرحباً ON ALAA STORE! أرغب بتفعيل تنبيه واتساب عند انخفاض سعر ${
          payload.productNameAr || payload.productName
        }${variantSuffix}${skuSuffix}. السعر الحالي: ${currentPrice}${
          triggerPrice ? ` — أبلغوني عند وصوله إلى ${triggerPrice} أو أقل` : ''
        }. رقمي: ${payload.whatsappPhone}${
          payload.customerName ? ` (${payload.customerName})` : ''
        }.`
      : `Hello ON ALAA STORE! Please activate my WhatsApp sale alert for ${
          payload.productName
        }${variantSuffix}${skuSuffix}. Current price: ${currentPrice}${
          triggerPrice ? ` — notify me if it drops to ${triggerPrice} or below` : ' — notify me on any sale'
        }. My number: ${payload.whatsappPhone}${
          payload.customerName ? ` (${payload.customerName})` : ''
        }.`;

  return `https://wa.me/${targetStoreNumber}?text=${encodeURIComponent(text)}`;
}

export function formatWhatsAppAlertConfirmation(params: {
  whatsappPhone: string;
  productName: string;
  subscribedPrice: number;
  targetPrice?: number;
  alreadySubscribed?: boolean;
  queuedLocally?: boolean;
}): { messageEn: string; messageAr: string } {
  const priceLabel = formatPriceDropUsd(params.targetPrice || params.subscribedPrice);
  const verbEn = params.targetPrice ? `at or below ${priceLabel}` : `below ${priceLabel}`;
  const verbAr = params.targetPrice ? `إلى ${priceLabel} أو أقل` : `عن ${priceLabel}`;

  if (params.alreadySubscribed) {
    return {
      messageEn: `${params.whatsappPhone} is already subscribed to WhatsApp sale alerts for ${params.productName} (${verbEn}).`,
      messageAr: `الرقم ${params.whatsappPhone} مسجل مسبقاً لتنبيهات واتساب عند انخفاض سعر ${params.productName} ${verbAr}.`,
    };
  }

  if (params.queuedLocally) {
    return {
      messageEn: `WhatsApp alert saved on this device for ${params.whatsappPhone} (${verbEn}). Cloud sync is temporarily busy — tap below to confirm directly on WhatsApp.`,
      messageAr: `تم حفظ تنبيه واتساب على هذا الجهاز للرقم ${params.whatsappPhone} (${verbAr}). المزامنة السحابية مشغولة مؤقتاً — يمكنك التأكيد مباشرة عبر واتساب أدناه.`,
    };
  }

  return {
    messageEn: `WhatsApp sale alert activated for ${params.whatsappPhone}. We will notify you when ${params.productName} drops ${verbEn}.`,
    messageAr: `تم تفعيل تنبيه واتساب للرقم ${params.whatsappPhone}. سنبلغك فور انخفاض سعر ${params.productName} ${verbAr}.`,
  };
}
