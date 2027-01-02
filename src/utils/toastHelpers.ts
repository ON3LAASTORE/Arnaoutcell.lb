import { Language } from '../types';
import { PromoValidationResult } from './checkoutHelpers';

export type ToastKind = 'wishlist' | 'cart' | 'coupon';
export type ToastTone = 'success' | 'accent' | 'neutral';

export interface ToastAction {
  label: string;
  target: 'wishlist' | 'cart';
}

export interface ToastMessage {
  id: string;
  kind: ToastKind;
  tone: ToastTone;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  action?: ToastAction;
  dedupeKey?: string;
  durationMs: number;
  createdAt: number;
}

export interface ToastEnqueueInput {
  kind: ToastKind;
  tone: ToastTone;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  action?: ToastAction;
  dedupeKey?: string;
  durationMs?: number;
}

export const MAX_VISIBLE_TOASTS = 3;
export const DEFAULT_TOAST_DURATION_MS = 3800;

export function enqueueToast(
  current: readonly ToastMessage[],
  input: ToastEnqueueInput,
  nowMs: number,
  id: string,
  maxVisible = MAX_VISIBLE_TOASTS
): ToastMessage[] {
  const durationMs =
    typeof input.durationMs === 'number' && Number.isFinite(input.durationMs) && input.durationMs > 0
      ? Math.round(input.durationMs)
      : DEFAULT_TOAST_DURATION_MS;

  const nextToast: ToastMessage = {
    id,
    kind: input.kind,
    tone: input.tone,
    title: input.title,
    description: input.description,
    thumbnailUrl: input.thumbnailUrl,
    action: input.action,
    dedupeKey: input.dedupeKey,
    durationMs,
    createdAt: nowMs,
  };

  const filtered = input.dedupeKey
    ? current.filter((item) => item.dedupeKey !== input.dedupeKey)
    : current.slice();

  const merged = [...filtered, nextToast];
  const safeMax = Math.max(1, Math.floor(maxVisible));
  return merged.length > safeMax ? merged.slice(merged.length - safeMax) : merged;
}

export function dismissToast(
  current: readonly ToastMessage[],
  id: string
): ToastMessage[] {
  return current.filter((item) => item.id !== id);
}

export function truncateToastProductTitle(title: string, maxChars = 48): string {
  const cleaned = title.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function buildWishlistToastInput(
  action: 'added' | 'removed' | 'imported',
  lang: Language,
  options?: { productTitle?: string; thumbnailUrl?: string; addedCount?: number; productId?: string }
): ToastEnqueueInput {
  const isAr = lang === 'ar';
  const title = options?.productTitle ? truncateToastProductTitle(options.productTitle) : undefined;
  const dedupeKey = options?.productId ? `wishlist:${options.productId}` : undefined;

  if (action === 'imported') {
    const count = Math.max(1, Math.floor(options?.addedCount ?? 1));
    return {
      kind: 'wishlist',
      tone: 'accent',
      title: isAr
        ? `تمت إضافة ${count} ${count === 1 ? 'منتج' : 'منتجات'} إلى المفضلة`
        : `Added ${count} ${count === 1 ? 'item' : 'items'} to wishlist`,
      action: { label: isAr ? 'عرض' : 'View', target: 'wishlist' },
      dedupeKey: 'wishlist:import',
    };
  }

  if (action === 'removed') {
    return {
      kind: 'wishlist',
      tone: 'neutral',
      title: isAr ? 'تمت الإزالة من المفضلة' : 'Removed from wishlist',
      description: title,
      thumbnailUrl: options?.thumbnailUrl,
      dedupeKey,
      durationMs: 2800,
    };
  }

  return {
    kind: 'wishlist',
    tone: 'accent',
    title: isAr ? 'تمت الإضافة إلى المفضلة' : 'Added to wishlist',
    description: title,
    thumbnailUrl: options?.thumbnailUrl,
    action: { label: isAr ? 'عرض' : 'View', target: 'wishlist' },
    dedupeKey,
  };
}

export function buildCartToastInput(
  action: 'added' | 'bundleAdded' | 'quantityUpdated' | 'removed' | 'cleared',
  lang: Language,
  options?: {
    productTitle?: string;
    thumbnailUrl?: string;
    quantity?: number;
    variantLabel?: string;
    color?: string;
    accessoryCount?: number;
    dedupeKey?: string;
    showViewCartAction?: boolean;
  }
): ToastEnqueueInput {
  const isAr = lang === 'ar';
  const shortTitle = options?.productTitle ? truncateToastProductTitle(options.productTitle) : undefined;
  const metaParts = [options?.variantLabel, options?.color].filter((v): v is string => Boolean(v && v.trim()));
  const descriptionParts = [
    shortTitle,
    metaParts.length > 0 ? metaParts.join(' · ') : undefined,
  ].filter((v): v is string => Boolean(v));
  const description = descriptionParts.length > 0 ? descriptionParts.join(' — ') : undefined;
  const viewCartAction: ToastAction | undefined =
    options?.showViewCartAction === false
      ? undefined
      : { label: isAr ? 'عرض السلة' : 'View cart', target: 'cart' };

  if (action === 'cleared') {
    return {
      kind: 'cart',
      tone: 'neutral',
      title: isAr ? 'تم إفراغ السلة' : 'Cart cleared',
      dedupeKey: 'cart:cleared',
      durationMs: 2800,
    };
  }

  if (action === 'removed') {
    return {
      kind: 'cart',
      tone: 'neutral',
      title: isAr ? 'تمت الإزالة من السلة' : 'Removed from cart',
      description: shortTitle,
      thumbnailUrl: options?.thumbnailUrl,
      dedupeKey: options?.dedupeKey,
      durationMs: 3000,
    };
  }

  if (action === 'quantityUpdated') {
    const qty = Math.max(1, Math.floor(options?.quantity ?? 1));
    return {
      kind: 'cart',
      tone: 'accent',
      title: isAr ? `تم تحديث الكمية (×${qty})` : `Quantity updated (×${qty})`,
      description: shortTitle,
      thumbnailUrl: options?.thumbnailUrl,
      dedupeKey: options?.dedupeKey,
      durationMs: 2600,
    };
  }

  if (action === 'bundleAdded') {
    const accCount = Math.max(0, Math.floor(options?.accessoryCount ?? 0));
    const totalCount = 1 + accCount;
    return {
      kind: 'cart',
      tone: 'success',
      title: isAr
        ? `تمت إضافة الباقة إلى السلة (${totalCount})`
        : `Bundle added to cart (${totalCount} items)`,
      description: shortTitle,
      thumbnailUrl: options?.thumbnailUrl,
      action: viewCartAction,
      dedupeKey: options?.dedupeKey,
      durationMs: 4200,
    };
  }

  const qty = Math.max(1, Math.floor(options?.quantity ?? 1));
  return {
    kind: 'cart',
    tone: 'success',
    title:
      qty > 1
        ? isAr
          ? `تمت إضافة ${qty} إلى السلة`
          : `Added ${qty} to cart`
        : isAr
          ? 'تمت الإضافة إلى السلة'
          : 'Added to cart',
    description,
    thumbnailUrl: options?.thumbnailUrl,
    action: viewCartAction,
    dedupeKey: options?.dedupeKey,
  };
}

export function buildCouponToastInput(
  result: PromoValidationResult,
  lang: Language
): ToastEnqueueInput {
  const isAr = lang === 'ar';
  const code = result.normalizedCode || '';
  const localizedMessage = (isAr ? result.messageAr : result.messageEn)?.trim();

  let description: string;
  if (result.discount > 0) {
    description = isAr
      ? `وفّرت $${result.discount.toFixed(2)}`
      : `Saved $${result.discount.toFixed(2)} on your order`;
  } else if (localizedMessage) {
    description = localizedMessage;
  } else {
    description = isAr ? 'تم تطبيق الخصم بنجاح' : 'Discount applied to your cart';
  }

  return {
    kind: 'coupon',
    tone: 'success',
    title: isAr ? `تم تفعيل الكوبون ${code}` : `Coupon ${code} applied`,
    description,
    dedupeKey: 'coupon:active',
    durationMs: 4500,
  };
}

export function buildCouponRemovedToastInput(
  code: string,
  lang: Language
): ToastEnqueueInput {
  const isAr = lang === 'ar';
  return {
    kind: 'coupon',
    tone: 'neutral',
    title: isAr ? 'تمت إزالة الكوبون' : 'Coupon removed',
    description: code ? code.trim().toUpperCase() : undefined,
    dedupeKey: 'coupon:active',
    durationMs: 2800,
  };
}
