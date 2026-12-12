import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Product } from '../types';
import {
  buildPriceDropAlertDocId,
  buildPriceDropAlertPayload,
  formatPriceDropConfirmation,
  normalizeSubscribedPrice,
  PriceDropAlertPayload,
  validatePriceDropEmail,
} from '../utils/priceDropAlertHelpers';
import {
  isFirestorePermissionError,
  isFirestoreQuotaExceededError,
  markFirestoreQuotaExceeded,
  withTimeout,
} from '../utils/firestoreQuotaHelpers';

export const PRICE_DROP_ALERTS_COLLECTION = 'price_drop_alerts';
const STORAGE_KEY = 'onalaa_price_drop_alerts_v1';

export interface LocalConfirmedPriceDropAlert {
  id: string;
  productId: string;
  email: string;
  subscribedPrice: number;
  variantId?: string;
  createdAt: string;
}

export interface PriceDropAlertSubscribeParams {
  product: Product;
  email: string;
  lang?: 'en' | 'ar';
  activePrice?: number;
  selectedVariantId?: string;
  selectedVariantLabel?: string;
  activeSku?: string;
  activeImageUrl?: string;
  source?: string;
}

export interface PriceDropAlertResult {
  success: boolean;
  messageEn: string;
  messageAr: string;
  alreadySubscribed?: boolean;
  persistedToFirestore?: boolean;
  subscribedPrice?: number;
  errorCode?: 'invalid-email' | 'quota-exceeded' | 'permission-denied' | 'write-failed';
  email?: string;
}

export interface PriceDropAlertServiceDeps {
  writeAlert?: (payload: PriceDropAlertPayload) => Promise<void>;
  storage?: Storage | null;
  onPermissionError?: (error: unknown, path: string) => never | void;
  nowIso?: () => string;
}

function resolveStorage(customStorage?: Storage | null): Storage | null {
  if (customStorage !== undefined) {
    return customStorage;
  }
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function getLocalConfirmedPriceDropAlerts(
  customStorage?: Storage | null
): LocalConfirmedPriceDropAlert[] {
  try {
    const storage = resolveStorage(customStorage);
    if (!storage) return [];
    const raw = storage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter(
          (item): item is LocalConfirmedPriceDropAlert =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            typeof item.productId === 'string' &&
            typeof item.email === 'string' &&
            typeof item.subscribedPrice === 'number'
        )
      : [];
  } catch {
    return [];
  }
}

export function hasConfirmedLocalPriceDropAlert(
  params: {
    productId: string;
    email: string;
    activePrice?: number;
    variantId?: string;
  },
  customStorage?: Storage | null
): boolean {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail) return false;
  const docId = buildPriceDropAlertDocId(params.productId, cleanEmail);
  const existing = getLocalConfirmedPriceDropAlerts(customStorage).find(
    (entry) => entry.id === docId
  );
  if (!existing) return false;

  if (params.activePrice !== undefined) {
    const normalizedPrice = normalizeSubscribedPrice(params.activePrice);
    if (existing.subscribedPrice !== normalizedPrice) {
      return false;
    }
  }
  if ((existing.variantId || '') !== (params.variantId || '')) {
    return false;
  }
  return true;
}

function saveConfirmedLocalPriceDropAlert(
  entry: LocalConfirmedPriceDropAlert,
  existingAlerts: LocalConfirmedPriceDropAlert[],
  customStorage?: Storage | null
): void {
  try {
    const storage = resolveStorage(customStorage);
    if (!storage) return;
    const filtered = existingAlerts.filter((item) => item.id !== entry.id);
    filtered.push(entry);
    storage.setItem(STORAGE_KEY, JSON.stringify(filtered.slice(-100)));
  } catch {
    // Non-critical local storage cache
  }
}

async function defaultWritePriceDropAlert(payload: PriceDropAlertPayload): Promise<void> {
  await withTimeout(
    setDoc(doc(db, PRICE_DROP_ALERTS_COLLECTION, payload.id), payload),
    4500,
    'Price drop alert request timed out.'
  );
}

function defaultPermissionErrorHandler(error: unknown, path: string): never {
  return handleFirestoreError(error, OperationType.WRITE, path);
}

export async function subscribeToPriceDropAlert(
  params: PriceDropAlertSubscribeParams,
  deps: PriceDropAlertServiceDeps = {}
): Promise<PriceDropAlertResult> {
  const validation = validatePriceDropEmail(params.email);

  if (!validation.valid) {
    return {
      success: false,
      persistedToFirestore: false,
      errorCode: 'invalid-email',
      messageEn:
        validation.errorEn || 'Please enter a valid email address (e.g. name@domain.com).',
      messageAr:
        validation.errorAr || 'يرجى إدخال بريد إلكتروني صحيح (مثال: name@domain.com).',
    };
  }

  const cleanEmail = validation.normalizedEmail;
  const payload = buildPriceDropAlertPayload({
    product: params.product,
    email: cleanEmail,
    lang: params.lang,
    activePrice: params.activePrice,
    selectedVariantId: params.selectedVariantId,
    selectedVariantLabel: params.selectedVariantLabel,
    activeSku: params.activeSku,
    activeImageUrl: params.activeImageUrl,
    source: params.source || 'product_page',
    createdAt: deps.nowIso?.(),
  });

  const existingAlerts = getLocalConfirmedPriceDropAlerts(deps.storage);
  const matchingExisting = existingAlerts.find(
    (item) =>
      item.id === payload.id &&
      item.subscribedPrice === payload.subscribedPrice &&
      (item.variantId || '') === (payload.variantId || '')
  );

  if (matchingExisting) {
    const messages = formatPriceDropConfirmation({
      email: cleanEmail,
      productName: payload.lang === 'ar' ? payload.productNameAr || payload.productName : payload.productName,
      subscribedPrice: payload.subscribedPrice,
      alreadySubscribed: true,
    });
    return {
      success: true,
      alreadySubscribed: true,
      persistedToFirestore: true,
      subscribedPrice: payload.subscribedPrice,
      email: cleanEmail,
      ...messages,
    };
  }

  const documentPath = `${PRICE_DROP_ALERTS_COLLECTION}/${payload.id}`;
  const writeAlert = deps.writeAlert ?? defaultWritePriceDropAlert;
  const onPermissionError = deps.onPermissionError ?? defaultPermissionErrorHandler;

  try {
    await writeAlert(payload);
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      onPermissionError(err, documentPath);
      return {
        success: false,
        persistedToFirestore: false,
        errorCode: 'permission-denied',
        email: cleanEmail,
        messageEn: 'Could not save your price drop alert right now due to permissions.',
        messageAr: 'تعذر حفظ تنبيه السعر حالياً بسبب صلاحيات الوصول.',
      };
    }

    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded({ storage: deps.storage });
      console.warn('Firestore price drop alert blocked by quota limit:', err);
      return {
        success: false,
        persistedToFirestore: false,
        errorCode: 'quota-exceeded',
        email: cleanEmail,
        messageEn:
          'Our price alert service has reached its temporary database limit. Please try again later.',
        messageAr:
          'وصلت خدمة تنبيهات السعر حالياً إلى الحد المؤقت لقاعدة البيانات. يرجى المحاولة لاحقاً.',
      };
    }

    console.warn('Firestore price drop alert subscription failed:', err);
    return {
      success: false,
      persistedToFirestore: false,
      errorCode: 'write-failed',
      email: cleanEmail,
      messageEn: 'Could not save your price drop alert right now. Please check your connection and try again.',
      messageAr: 'تعذر حفظ تنبيه السعر حالياً. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.',
    };
  }

  saveConfirmedLocalPriceDropAlert(
    {
      id: payload.id,
      productId: payload.productId,
      email: cleanEmail,
      subscribedPrice: payload.subscribedPrice,
      variantId: payload.variantId,
      createdAt: payload.createdAt,
    },
    existingAlerts,
    deps.storage
  );

  const messages = formatPriceDropConfirmation({
    email: cleanEmail,
    productName: payload.lang === 'ar' ? payload.productNameAr || payload.productName : payload.productName,
    subscribedPrice: payload.subscribedPrice,
    alreadySubscribed: false,
  });

  return {
    success: true,
    alreadySubscribed: false,
    persistedToFirestore: true,
    subscribedPrice: payload.subscribedPrice,
    email: cleanEmail,
    ...messages,
  };
}
