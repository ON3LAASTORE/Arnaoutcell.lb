import { Language } from '../types';
import { computeLuxurySubtotal, formatLuxuryUsdPrice } from './productLuxuryDetailHelpers';

export const DEFAULT_WHATSAPP_NUMBER = '96170773067';

export interface QuickOrderWhatsAppInput {
  productName: string;
  currentPrice: number;
  quantity?: number;
  selectedColor?: string;
  selectedCapacity?: string;
  sku?: string;
  productUrl?: string;
  storeWhatsapp?: string;
  storeName?: string;
  lang?: Language;
}

/**
 * Normalizes a store WhatsApp phone number to international digits (defaults to 96170773067).
 */
export function sanitizeWhatsAppPhone(rawPhone?: string): string {
  const digits = (rawPhone || '').replace(/[^\d]/g, '');
  if (!digits) return DEFAULT_WHATSAPP_NUMBER;
  if (digits.length === 8) {
    return `961${digits}`;
  }
  return digits;
}

/**
 * Builds the localized pre-filled WhatsApp quick-order message containing the product name
 * and current active price, plus optional selected color, capacity, quantity, SKU, and URL.
 */
export function buildQuickOrderWhatsAppMessage(input: QuickOrderWhatsAppInput): string {
  const lang: Language = input.lang === 'ar' ? 'ar' : 'en';
  const storeName = (input.storeName || 'ON ALAA STORE').trim() || 'ON ALAA STORE';
  const cleanTitle = (input.productName || '').trim() || 'Product';
  const safePrice =
    typeof input.currentPrice === 'number' && Number.isFinite(input.currentPrice) && input.currentPrice >= 0
      ? input.currentPrice
      : 0;
  const formattedPrice = formatLuxuryUsdPrice(safePrice);
  const safeQty =
    typeof input.quantity === 'number' && Number.isFinite(input.quantity) && input.quantity >= 1
      ? Math.floor(input.quantity)
      : 1;
  const subtotalFormatted = formatLuxuryUsdPrice(computeLuxurySubtotal(safePrice, safeQty));
  const cleanColor = input.selectedColor?.trim();
  const cleanCapacity = input.selectedCapacity?.trim();
  const cleanSku = input.sku?.trim();
  const cleanUrl = input.productUrl?.trim();

  if (lang === 'ar') {
    const lines = [
      `مرحباً ${storeName}! أود تقديم طلب سريع عبر واتساب:`,
      `• المنتج: ${cleanTitle}`,
      `• السعر الحالي: ${formattedPrice} USD`,
    ];
    if (cleanColor) lines.push(`• اللون: ${cleanColor}`);
    if (cleanCapacity) lines.push(`• السعة: ${cleanCapacity}`);
    if (safeQty > 1) {
      lines.push(`• الكمية: ${safeQty} (الإجمالي: ${subtotalFormatted} USD)`);
    }
    if (cleanSku) lines.push(`• الرمز (SKU): ${cleanSku}`);
    if (cleanUrl) lines.push(`• الرابط: ${cleanUrl}`);
    lines.push('يرجى تأكيد التوفر والتوصيل في لبنان.');
    return lines.join('\n');
  }

  const lines = [
    `Hello ${storeName}! I would like to place a Quick Order:`,
    `• Product: ${cleanTitle}`,
    `• Current Price: ${formattedPrice} USD`,
  ];
  if (cleanColor) lines.push(`• Color: ${cleanColor}`);
  if (cleanCapacity) lines.push(`• Capacity: ${cleanCapacity}`);
  if (safeQty > 1) {
    lines.push(`• Quantity: ${safeQty} (Subtotal: ${subtotalFormatted} USD)`);
  }
  if (cleanSku) lines.push(`• SKU: ${cleanSku}`);
  if (cleanUrl) lines.push(`• Link: ${cleanUrl}`);
  lines.push('Please confirm availability and delivery in Lebanon.');
  return lines.join('\n');
}

/**
 * Builds the complete https://wa.me/... URL with URI-encoded quick-order message.
 */
export function buildQuickOrderWhatsAppUrl(input: QuickOrderWhatsAppInput): string {
  const phone = sanitizeWhatsAppPhone(input.storeWhatsapp);
  const message = buildQuickOrderWhatsAppMessage(input);
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
