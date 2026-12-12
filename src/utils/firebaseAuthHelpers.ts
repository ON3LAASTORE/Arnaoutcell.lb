export interface FirebaseAuthErrorMessage {
  code: string;
  messageEn: string;
  messageAr: string;
}

const VALID_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const DEFAULT_DESIGNATED_ADMIN_EMAIL = 'alaa@onalaastore.com';

export function readDesignatedAdminEmail(explicitOverride?: string): string {
  if (typeof explicitOverride === 'string' && VALID_EMAIL_REGEX.test(explicitOverride.trim())) {
    return explicitOverride.trim().toLowerCase();
  }

  const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
  const fromVite = metaEnv?.VITE_ADMIN_EMAIL?.trim();
  if (fromVite && VALID_EMAIL_REGEX.test(fromVite)) {
    return fromVite.toLowerCase();
  }

  if (typeof process !== 'undefined') {
    const fromProcess = process.env?.VITE_ADMIN_EMAIL?.trim();
    if (fromProcess && VALID_EMAIL_REGEX.test(fromProcess)) {
      return fromProcess.toLowerCase();
    }
  }

  return DEFAULT_DESIGNATED_ADMIN_EMAIL;
}

/**
 * Resolves the Admin Login portal identifier:
 * - Full email addresses pass through normalized to lowercase.
 * - Username "AlAA" (case-insensitive) maps to the designated admin email.
 * - Other valid portal usernames map cleanly to their directory emails or domain fallback.
 */
export function resolveFirebaseAdminLoginEmail(
  usernameOrEmail: string,
  designatedAdminEmail?: string
): string | null {
  const trimmed = typeof usernameOrEmail === 'string' ? usernameOrEmail.trim() : '';
  if (!trimmed) return null;

  if (VALID_EMAIL_REGEX.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  const normalized = trimmed.toLowerCase();
  if (normalized === 'alaa') {
    return readDesignatedAdminEmail(designatedAdminEmail);
  }
  if (normalized === 'admin') {
    return 'admin@arnaoutcell.com';
  }

  // Reject whitespace or control characters in non-email identifiers
  if (/\s/.test(normalized)) {
    return null;
  }

  return `${normalized}@onalaastore.com`;
}

export function isValidAdminEmailFormat(value: string): boolean {
  return typeof value === 'string' && VALID_EMAIL_REGEX.test(value.trim());
}

export function mapFirebaseAuthError(error: unknown): FirebaseAuthErrorMessage {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-login-credentials':
      return {
        code,
        messageEn:
          'Invalid administrator email or password. Verify the account exists under Firebase Console → Authentication → Users.',
        messageAr:
          'البريد الإلكتروني أو كلمة المرور غير صحيحة. تأكد من إنشاء حساب المدير في Firebase Authentication.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        messageEn:
          'Email/Password sign-in is disabled in Firebase Console. Enable it under Authentication → Sign-in method.',
        messageAr:
          'تم تعطيل تسجيل الدخول بالبريد الإلكتروني وكلمة المرور في Firebase Console. يرجى تفعيله من إعدادات Sign-in method.',
      };
    case 'auth/user-disabled':
      return {
        code,
        messageEn: 'This administrator account has been disabled in Firebase Authentication.',
        messageAr: 'تم تعطيل حساب المدير هذا في Firebase Authentication.',
      };
    case 'auth/invalid-email':
      return {
        code,
        messageEn: 'Please enter a valid administrator email address or username (AlAA).',
        messageAr: 'يرجى إدخال بريد إلكتروني صحيح أو اسم المستخدم (AlAA).',
      };
    case 'auth/too-many-requests':
      return {
        code,
        messageEn: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
        messageAr: 'محاولات تسجيل دخول متكررة فاشلة. يرجى الانتظار قليلاً والمحاولة لاحقاً.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        messageEn: 'Network error while contacting Firebase Authentication. Check your connection and retry.',
        messageAr: 'تعذر الاتصال بخدمة Firebase Authentication. تحقق من اتصال الإنترنت وحاول مجدداً.',
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        code,
        messageEn: 'Google Sign-In was cancelled before completion.',
        messageAr: 'تم إلغاء تسجيل الدخول عبر Google قبل الاكتمال.',
      };
    default:
      return {
        code: code || 'auth/unknown',
        messageEn: 'Authentication failed. Please check your credentials and try again.',
        messageAr: 'فشلت عملية المصادقة. يرجى التحقق من بيانات الدخول والمحاولة مرة أخرى.',
      };
  }
}

export type AdminRouteGateDecision = 'loading' | 'login' | 'dashboard';

export function resolveAdminRouteGate(
  isAuthenticated: boolean,
  loading: boolean
): AdminRouteGateDecision {
  if (loading && !isAuthenticated) {
    return 'loading';
  }
  if (!isAuthenticated) {
    return 'login';
  }
  return 'dashboard';
}
