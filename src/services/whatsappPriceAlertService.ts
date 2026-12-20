import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Product } from '../types';
import {
  WHATSAPP_PRICE_ALERTS_COLLECTION,
  WhatsAppPriceDropAlertPayload,
  buildWhatsAppPriceAlertDocId,
  buildWhatsAppPriceAlertPayload,
  formatWhatsAppAlertConfirmation,
  validateWhatsAppAlertPhone,
} from '../utils/whatsappPriceAlertHelpers';
import { normalizeSubscribedPrice } from '../utils/priceDropAlertHelpers';
import {
  isFirestoreInQuotaCooldown,
  isFirestorePermissionError,
  isFirestoreQuotaExceededError,
  markFirestoreQuotaExceeded,
  withTimeout,
} from '../utils/firestoreQuotaHelpers';

const STORAGE_KEY = 'onalaa_whatsapp_price_alerts_v1';

export interface LocalWhatsAppPriceAlert {
  id: string;
  productId: string;
  whatsappPhone: string;
  subscribedPrice: number;
  targetPrice?: number;
  variantId?: string;
  persistedToFirestore: boolean;
  createdAt: string;
}

export interface WhatsAppPriceAlertSubscribeParams {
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
}

export interface WhatsAppPriceAlertResult {
  success: boolean;
  messageEn: string;
  messageAr: string;
  alreadySubscribed?: boolean;
  persistedToFirestore?: boolean;
  queuedLocally?: boolean;
  payload?: WhatsAppPriceDropAlertPayload;
  errorCode?: 'invalid-phone' | 'invalid-target-price' | 'permission-denied';
}

export interface WhatsAppPriceAlertServiceDeps {
  writeAlert?: (payload: WhatsAppPriceDropAlertPayload) => Promise<void>;
  storage?: Storage | null;
  onPermissionError?: (error: unknown, path: string) => never | void;
  nowIso?: () => string;
}

function resolveStorage(customStorage?: Storage | null): Storage | null {
  if (customStorage !== undefined) return customStorage;
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function getLocalWhatsAppPriceAlerts(
  customStorage?: Storage | null
): LocalWhatsAppPriceAlert[] {
  try {
    const storage = resolveStorage(customStorage);
    if (!storage) return [];
    const raw = storage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter(
          (item): item is LocalWhatsAppPriceAlert =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            typeof item.productId === 'string' &&
            typeof item.whatsappPhone === 'string' &&
            typeof item.subscribedPrice === 'number'
        )
      : [];
  } catch {
    return [];
  }
}

export function hasLocalWhatsAppPriceAlert(
  params: {
    productId: string;
    whatsappPhone: string;
    activePrice?: number;
    targetPrice?: number;
    variantId?: string;
  },
  customStorage?: Storage | null
): boolean {
  const check = validateWhatsAppAlertPhone(params.whatsappPhone);
  if (!check.valid) return false;
  const docId = buildWhatsAppPriceAlertDocId(params.productId, check.normalizedPhone);
  const existing = getLocalWhatsAppPriceAlerts(customStorage).find((entry) => entry.id === docId);
  if (!existing) return false;

  if (
    params.activePrice !== undefined &&
    existing.subscribedPrice !== normalizeSubscribedPrice(params.activePrice)
  ) {
    return false;
  }
  if ((existing.targetPrice || 0) !== (params.targetPrice ? normalizeSubscribedPrice(params.targetPrice) : 0)) {
    return false;
  }
  if ((existing.variantId || '') !== (params.variantId || '')) {
    return false;
  }
  return true;
}

function saveLocalWhatsAppPriceAlert(
  entry: LocalWhatsAppPriceAlert,
  existingAlerts: LocalWhatsAppPriceAlert[],
  customStorage?: Storage | null
): void {
  try {
    const storage = resolveStorage(customStorage);
    if (!storage) return;
    const filtered = existingAlerts.filter((item) => item.id !== entry.id);
    filtered.unshift(entry);
    storage.setItem(STORAGE_KEY, JSON.stringify(filtered.slice(0, 100)));
  } catch {
    // Non-critical storage fallback
  }
}

async function defaultWriteAlert(payload: WhatsAppPriceDropAlertPayload): Promise<void> {
  await withTimeout(
    setDoc(doc(db, WHATSAPP_PRICE_ALERTS_COLLECTION, payload.id), payload),
    4500,
    'WhatsApp price alert request timed out.'
  );
}

function defaultPermissionErrorHandler(error: unknown, path: string): never {
  return handleFirestoreError(error, OperationType.WRITE, path);
}

export async function subscribeToWhatsAppPriceAlert(
  params: WhatsAppPriceAlertSubscribeParams,
  deps: WhatsAppPriceAlertServiceDeps = {}
): Promise<WhatsAppPriceAlertResult> {
  const phoneCheck = validateWhatsAppAlertPhone(params.whatsappPhone);
  if (!phoneCheck.valid) {
    return {
      success: false,
      persistedToFirestore: false,
      errorCode: 'invalid-phone',
      messageEn:
        phoneCheck.errorEn ||
        'Please enter a valid WhatsApp phone number (e.g. +961 70 773 067).',
      messageAr:
        phoneCheck.errorAr ||
        'يرجى إدخال رقم واتساب صحيح (مثال: 067 773 70 961+).',
    };
  }

  const basePrice = normalizeSubscribedPrice(
    params.activePrice !== undefined ? params.activePrice : params.product.price
  );

  if (params.targetPrice !== undefined && params.targetPrice !== null) {
    const normalizedTarget = normalizeSubscribedPrice(params.targetPrice);
    if (normalizedTarget <= 0 || (basePrice > 0 && normalizedTarget >= basePrice)) {
      return {
        success: false,
        persistedToFirestore: false,
        errorCode: 'invalid-target-price',
        messageEn: `Target price must be lower than the current price ($${basePrice}).`,
        messageAr: `يجب أن يكون السعر المستهدف أقل من السعر الحالي ($${basePrice}).`,
      };
    }
  }

  const payload = buildWhatsAppPriceAlertPayload({
    product: params.product,
    whatsappPhone: phoneCheck.normalizedPhone,
    customerName: params.customerName,
    lang: params.lang,
    activePrice: basePrice,
    targetPrice: params.targetPrice,
    discountThresholdPercent: params.discountThresholdPercent,
    selectedVariantId: params.selectedVariantId,
    selectedVariantLabel: params.selectedVariantLabel,
    activeSku: params.activeSku,
    activeImageUrl: params.activeImageUrl,
    source: params.source || 'product_page_modal',
    createdAt: deps.nowIso?.(),
  });

  const existingAlerts = getLocalWhatsAppPriceAlerts(deps.storage);
  const matchingExisting = existingAlerts.find(
    (entry) =>
      entry.id === payload.id &&
      entry.subscribedPrice === payload.subscribedPrice &&
      (entry.targetPrice || 0) === (payload.targetPrice || 0) &&
      (entry.variantId || '') === (payload.variantId || '')
  );

  if (matchingExisting) {
    const copy = formatWhatsAppAlertConfirmation({
      whatsappPhone: payload.whatsappPhone,
      productName:
        payload.lang === 'ar'
          ? payload.productNameAr || payload.productName
          : payload.productName,
      subscribedPrice: payload.subscribedPrice,
      targetPrice: payload.targetPrice,
      alreadySubscribed: true,
    });
    return {
      success: true,
      alreadySubscribed: true,
      persistedToFirestore: matchingExisting.persistedToFirestore,
      queuedLocally: !matchingExisting.persistedToFirestore,
      payload,
      ...copy,
    };
  }

  let persistedToFirestore = false;
  let queuedLocally = false;
  const documentPath = `${WHATSAPP_PRICE_ALERTS_COLLECTION}/${payload.id}`;
  const writeAlert = deps.writeAlert ?? defaultWriteAlert;
  const onPermissionError = deps.onPermissionError ?? defaultPermissionErrorHandler;

  if (deps.writeAlert || !isFirestoreInQuotaCooldown({ storage: deps.storage })) {
    try {
      await writeAlert(payload);
      persistedToFirestore = true;
    } catch (err) {
      if (isFirestorePermissionError(err)) {
        onPermissionError(err, documentPath);
        return {
          success: false,
          persistedToFirestore: false,
          errorCode: 'permission-denied',
          messageEn: 'Could not save your WhatsApp price alert due to permissions.',
          messageAr: 'تعذر حفظ تنبيه واتساب حالياً بسبب صلاحيات الوصول.',
        };
      }

      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded({ storage: deps.storage });
      }
      console.warn('WhatsApp price alert cloud sync queued locally:', err);
      queuedLocally = true;
    }
  } else {
    queuedLocally = true;
  }

  saveLocalWhatsAppPriceAlert(
    {
      id: payload.id,
      productId: payload.productId,
      whatsappPhone: payload.whatsappPhone,
      subscribedPrice: payload.subscribedPrice,
      targetPrice: payload.targetPrice,
      variantId: payload.variantId,
      persistedToFirestore,
      createdAt: payload.createdAt,
    },
    existingAlerts,
    deps.storage
  );

  const copy = formatWhatsAppAlertConfirmation({
    whatsappPhone: payload.whatsappPhone,
    productName:
      payload.lang === 'ar'
        ? payload.productNameAr || payload.productName
        : payload.productName,
    subscribedPrice: payload.subscribedPrice,
    targetPrice: payload.targetPrice,
    alreadySubscribed: false,
    queuedLocally,
  });

  return {
    success: true,
    alreadySubscribed: false,
    persistedToFirestore,
    queuedLocally,
    payload,
    ...copy,
  };
}
