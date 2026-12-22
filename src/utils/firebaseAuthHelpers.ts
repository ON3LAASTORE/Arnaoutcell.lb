export interface FirebaseAuthErrorMessage {
  code: string;
  messageEn: string;
  messageAr: string;
}

const VALID_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const DEFAULT_DESIGNATED_ADMIN_EMAIL = 'alaa@onalaastore.com';

export const DEFAULT_ALLOWED_ADMIN_EMAILS: readonly string[] = [
  'optimatech.lb@gmail.com',
  'alaa@onalaastore.com',
  'admin@arnaoutcell.com',
  'admin@onalaastore.com',
];

export const ADMIN_REDIRECT_STORAGE_KEY = 'onalaa_admin_redirect_target';

const ADMIN_PATH_TO_TAB: Record<string, string> = {
  dashboard: 'overview',
  overview: 'overview',
  statistics: 'statistics',
  analytics: 'statistics',
  products: 'products',
  offers: 'offers',
  bundles: 'offers',
  orders: 'orders',
  inventory: 'inventory',
  categories: 'categories',
  brands: 'categories',
  content: 'content',
  customers: 'customers',
  activity_log: 'activity_log',
  'activity-log': 'activity_log',
  settings: 'settings',
  social_marketing: 'social_marketing',
  'social-marketing': 'social_marketing',
};

function readEnvValue(key: string): string | undefined {
  const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
  const fromVite = metaEnv?.[key]?.trim();
  if (fromVite) return fromVite;

  if (typeof process !== 'undefined') {
    const fromProcess = process.env?.[key]?.trim();
    if (fromProcess) return fromProcess;
  }

  return undefined;
}

export function parseEnvAllowlist(raw?: string | null, lowercase = true): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const normalized = lowercase ? trimmed.toLowerCase() : trimmed;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

export function readDesignatedAdminEmail(explicitOverride?: string): string {
  if (typeof explicitOverride === 'string' && VALID_EMAIL_REGEX.test(explicitOverride.trim())) {
    return explicitOverride.trim().toLowerCase();
  }

  const fromEnv = readEnvValue('VITE_ADMIN_EMAIL');
  if (fromEnv && VALID_EMAIL_REGEX.test(fromEnv)) {
    return fromEnv.toLowerCase();
  }

  return DEFAULT_DESIGNATED_ADMIN_EMAIL;
}

export function readAllowedAdminEmails(explicitAllowlistOverride?: string): string[] {
  const merged = new Set<string>();
  const fromOverride = parseEnvAllowlist(explicitAllowlistOverride, true);
  const fromEnvList = parseEnvAllowlist(readEnvValue('VITE_ADMIN_EMAILS'), true);
  const designated = readDesignatedAdminEmail();

  for (const email of [...DEFAULT_ALLOWED_ADMIN_EMAILS, designated, ...fromEnvList, ...fromOverride]) {
    const normalized = email.trim().toLowerCase();
    if (VALID_EMAIL_REGEX.test(normalized)) {
      merged.add(normalized);
    }
  }
  return Array.from(merged);
}

export function readAllowedAdminUids(explicitAllowlistOverride?: string): string[] {
  const merged = new Set<string>();
  const fromOverride = parseEnvAllowlist(explicitAllowlistOverride, false);
  const fromEnvList = parseEnvAllowlist(readEnvValue('VITE_ADMIN_UIDS'), false);
  for (const uid of [...fromEnvList, ...fromOverride]) {
    if (uid) merged.add(uid);
  }
  return Array.from(merged);
}

export function isEmailInAdminAllowlist(
  email: string | null | undefined,
  explicitAllowlistOverride?: string,
  designatedAdminEmail?: string
): boolean {
  const emailLower = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!emailLower || !VALID_EMAIL_REGEX.test(emailLower)) return false;

  const designated = readDesignatedAdminEmail(designatedAdminEmail);
  if (emailLower === designated) return true;

  const allowlist = readAllowedAdminEmails(explicitAllowlistOverride);
  return allowlist.includes(emailLower);
}

export function isUidInAdminAllowlist(
  uid: string | null | undefined,
  explicitAllowlistOverride?: string
): boolean {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid) return false;
  return readAllowedAdminUids(explicitAllowlistOverride).includes(cleanUid);
}

/**
 * Extracts a safe internal `/admin` or `/admin/...` redirect target ONLY if the input
 * explicitly points to an internal admin route. Rejects external URLs, protocol-relative
 * URLs (`//...`), backslashes, and non-admin paths.
 */
export function extractAdminRedirectTarget(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  let candidate = raw.trim();
  if (!candidate) return null;

  // Attempt one safe decode in case Gmail/query encoding wrapped the path
  try {
    const decoded = decodeURIComponent(candidate);
    if (decoded && decoded !== candidate) {
      candidate = decoded.trim();
    }
  } catch {
    return null;
  }

  // Strictly block protocol-relative, backslash, scheme-bearing, or non-leading-slash values
  if (
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.includes('\\') ||
    /^[a-z][a-z0-9+.-]*:/i.test(candidate)
  ) {
    return null;
  }

  // Strip query string / hash so redirects stay clean internal admin paths
  const pathname = candidate.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  const lower = pathname.toLowerCase();

  if (lower === '/admin') {
    return '/admin';
  }
  if (!lower.startsWith('/admin/')) {
    return null;
  }

  const subSegment = lower.slice('/admin/'.length).split('/')[0]?.trim();
  if (!subSegment || !/^[a-z0-9_-]+$/.test(subSegment)) {
    return '/admin';
  }

  if (subSegment === 'login') {
    return '/admin/login';
  }

  return `/admin/${subSegment}`;
}

export function sanitizeInternalAdminRedirectPath(raw: string | null | undefined): string {
  return extractAdminRedirectTarget(raw) || '/admin';
}

export function resolveAdminTabFromPath(pathname: string | null | undefined): string | null {
  const safePath = extractAdminRedirectTarget(pathname);
  if (!safePath || safePath === '/admin' || safePath === '/admin/login') {
    return null;
  }
  const segment = safePath.slice('/admin/'.length).toLowerCase();
  return ADMIN_PATH_TO_TAB[segment] || null;
}

export function buildAdminPathForTab(tab: string | null | undefined): string {
  const cleanTab = (tab || 'overview').trim().toLowerCase();
  if (!cleanTab || cleanTab === 'overview' || cleanTab === 'dashboard') {
    return '/admin/dashboard';
  }
  if (!/^[a-z0-9_-]+$/.test(cleanTab)) {
    return '/admin';
  }
  return `/admin/${cleanTab}`;
}

export function savePendingAdminRedirect(rawTarget: string | null | undefined): void {
  if (typeof window === 'undefined') return;
  const safe = extractAdminRedirectTarget(rawTarget);
  if (!safe || safe === '/admin/login') return;
  try {
    window.sessionStorage.setItem(ADMIN_REDIRECT_STORAGE_KEY, safe);
  } catch {
    // ignore storage errors
  }
}

export function readPendingAdminRedirect(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(ADMIN_REDIRECT_STORAGE_KEY);
    return extractAdminRedirectTarget(raw);
  } catch {
    return null;
  }
}

export function clearPendingAdminRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ADMIN_REDIRECT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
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
          'This sign-in method is disabled in Firebase Console. Enable it under Authentication → Sign-in method.',
        messageAr:
          'تم تعطيل طريقة تسجيل الدخول هذه في Firebase Console. يرجى تفعيلها من إعدادات Sign-in method.',
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        messageEn:
          'This domain is not authorized for Firebase sign-in. Add your Vercel production/preview domain under Firebase Console → Authentication → Settings → Authorized domains.',
        messageAr:
          'هذا النطاق غير مصرح به لتسجيل الدخول عبر Firebase. أضف نطاق Vercel في Firebase Console → Authentication → Settings → Authorized domains.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        messageEn:
          'Google Sign-In popup was blocked by your browser or email app. Click "Continue with Redirect Sign-In" below or allow popups.',
        messageAr:
          'تم حظر نافذة تسجيل الدخول المنبثقة من Google. اضغط على "المتابعة عبر إعادة التوجيه" أدناه أو اسمح بالنوافذ المنبثقة.',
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

export type AdminRouteGateDecision = 'loading' | 'login' | 'denied' | 'dashboard';

export function resolveAdminRouteGate(
  isAuthenticated: boolean,
  loading: boolean,
  hasDeniedAccount: boolean = false
): AdminRouteGateDecision {
  if (loading && !isAuthenticated) {
    return 'loading';
  }
  if (isAuthenticated) {
    return 'dashboard';
  }
  if (hasDeniedAccount) {
    return 'denied';
  }
  return 'login';
}
