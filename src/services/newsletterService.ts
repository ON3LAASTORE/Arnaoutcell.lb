import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  buildSubscriberPayload,
  isValidEmailFormat,
  NewsletterSubscriberPayload,
  normalizeEmail,
} from '../utils/newsletterHelpers';
import {
  isFirestorePermissionError,
  isFirestoreQuotaExceededError,
  markFirestoreQuotaExceeded,
  withTimeout,
} from '../utils/firestoreQuotaHelpers';

export {
  buildSubscriberPayload,
  isValidEmailFormat,
  normalizeEmail,
  sanitizeSubscriberId,
} from '../utils/newsletterHelpers';

export const NEWSLETTER_COLLECTION = 'newsletter_subscribers';
const STORAGE_KEY = 'arnaout_newsletter_subscribers';

export interface NewsletterSubscriptionResult {
  success: boolean;
  messageEn: string;
  messageAr: string;
  alreadySubscribed?: boolean;
  persistedToFirestore?: boolean;
  errorCode?: 'invalid-email' | 'quota-exceeded' | 'permission-denied' | 'write-failed';
  email?: string;
}

export interface NewsletterServiceDeps {
  writeSubscriber?: (payload: NewsletterSubscriberPayload) => Promise<void>;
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

export function getLocalSubscribers(customStorage?: Storage | null): string[] {
  try {
    const storage = resolveStorage(customStorage);
    if (!storage) return [];
    const raw = storage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveConfirmedLocalSubscriber(
  email: string,
  existingSubscribers: string[],
  customStorage?: Storage | null
): void {
  try {
    const storage = resolveStorage(customStorage);
    if (!storage) return;
    const deduped = Array.from(new Set([...existingSubscribers, email]));
    storage.setItem(STORAGE_KEY, JSON.stringify(deduped));
  } catch {
    // Non-critical local storage cache
  }
}

async function defaultWriteSubscriber(payload: NewsletterSubscriberPayload): Promise<void> {
  await withTimeout(
    setDoc(doc(db, NEWSLETTER_COLLECTION, payload.id), payload),
    4500,
    'Newsletter subscription request timed out.'
  );
}

function defaultPermissionErrorHandler(error: unknown, path: string): never {
  return handleFirestoreError(error, OperationType.WRITE, path);
}

export async function subscribeToNewsletter(
  email: string,
  lang: 'en' | 'ar' = 'en',
  source: string = 'footer',
  deps: NewsletterServiceDeps = {}
): Promise<NewsletterSubscriptionResult> {
  const cleanEmail = normalizeEmail(email);

  if (!isValidEmailFormat(cleanEmail)) {
    return {
      success: false,
      persistedToFirestore: false,
      errorCode: 'invalid-email',
      messageEn: 'Please enter a valid email address (e.g. name@domain.com).',
      messageAr: 'يرجى إدخال بريد إلكتروني صحيح (مثال: name@domain.com).',
    };
  }

  const existingSubscribers = getLocalSubscribers(deps.storage);
  if (existingSubscribers.includes(cleanEmail)) {
    return {
      success: true,
      alreadySubscribed: true,
      persistedToFirestore: true,
      email: cleanEmail,
      messageEn: `You are already subscribed with ${cleanEmail} for ON ALAA STORE marketing updates and special tech deals.`,
      messageAr: `البريد الإلكتروني ${cleanEmail} مشترك بالفعل في نشرة ON ALAA STORE للعروض والتحديثات الحصرية.`,
    };
  }

  const subscriberData = buildSubscriberPayload(cleanEmail, lang, source, deps.nowIso?.());
  const documentPath = `${NEWSLETTER_COLLECTION}/${subscriberData.id}`;
  const writeSubscriber = deps.writeSubscriber ?? defaultWriteSubscriber;
  const onPermissionError = deps.onPermissionError ?? defaultPermissionErrorHandler;

  try {
    await writeSubscriber(subscriberData);
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      onPermissionError(err, documentPath);
      return {
        success: false,
        persistedToFirestore: false,
        errorCode: 'permission-denied',
        email: cleanEmail,
        messageEn: 'Subscription permission was denied. Please try again later.',
        messageAr: 'تم رفض صلاحية حفظ الاشتراك. يرجى المحاولة لاحقاً.',
      };
    }

    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded({ storage: deps.storage });
      console.warn('Firestore newsletter subscription blocked by quota limit:', err);
      return {
        success: false,
        persistedToFirestore: false,
        errorCode: 'quota-exceeded',
        email: cleanEmail,
        messageEn:
          'Our subscription service has reached its temporary database limit. Please try again later.',
        messageAr:
          'وصلت خدمة الاشتراك حالياً إلى الحد المؤقت لقاعدة البيانات. يرجى المحاولة لاحقاً.',
      };
    }

    console.warn('Firestore newsletter subscription failed:', err);
    return {
      success: false,
      persistedToFirestore: false,
      errorCode: 'write-failed',
      email: cleanEmail,
      messageEn: 'Could not save your subscription right now. Please check your connection and try again.',
      messageAr: 'تعذر حفظ اشتراكك حالياً. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.',
    };
  }

  saveConfirmedLocalSubscriber(cleanEmail, existingSubscribers, deps.storage);

  return {
    success: true,
    alreadySubscribed: false,
    persistedToFirestore: true,
    email: cleanEmail,
    messageEn: `Subscribed ${cleanEmail}. Watch your inbox for marketing updates, flash discounts, and special tech deals.`,
    messageAr: `تم تسجيل ${cleanEmail} بنجاح. ستصلك أحدث العروض التقنية والتخفيضات الحصرية عبر البريد الإلكتروني.`,
  };
}

