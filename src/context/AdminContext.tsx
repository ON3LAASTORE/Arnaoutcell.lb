import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  ReactNode,
} from 'react';
import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  sendPasswordResetEmail,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from 'firebase/auth';
import { AdminPermission, AdminRole, AdminUser } from '../types';
import {
  ADMIN_SESSION_EXPIRED_EVENT,
  changeAdminPassword,
  purgeLegacyAdminAuthStorage,
  clearAdminApiToken,
  exchangeFirebaseIdTokenForAdminSession,
  logoutAdminSession,
  registerFirebaseIdTokenProvider,
  evaluatePasswordStrength,
} from '../services/authService';
import { safeStorageSetItem } from '../utils/storageQuotaHelpers';
import { fetchAdminActivityLogs, recordAdminActivity } from '../services/activityLogService';
import {
  ADMIN_ACTIVITY_THROTTLE_MS,
  ADMIN_LAST_ACTIVITY_STORAGE_KEY,
  ADMIN_SESSION_TIMEOUT_MS,
  AdminLogoutReason,
  computeSessionTimerState,
  parseStoredActivityTimestamp,
  shouldPausePassiveActivityReset,
  shouldRecordActivityUpdate,
} from '../utils/adminSessionTimerHelpers';
import {
  getEffectivePermissions,
  hasAdminPermission,
  hasAdminRole,
  isBootstrappedAdminEmail,
} from '../utils/adminPermissionHelpers';
import {
  BuildPermissionDeniedInput,
  emitPermissionDenied,
  guardActionWithPermission,
  PermissionDeniedDetail,
} from '../utils/permissionDeniedHelpers';
import {
  extractAdminRedirectTarget,
  isUidInAdminAllowlist,
  mapFirebaseAuthError,
  resolveFirebaseAdminLoginEmail,
  savePendingAdminRedirect,
} from '../utils/firebaseAuthHelpers';
import {
  buildAdminUserFromFirebaseUser,
  lookupFirestoreAdminAccess,
  syncSignedInSuperAdminProfile,
} from '../services/adminProfileService';
import { firebaseApp } from '../firebase';

const auth = getAuth(firebaseApp);

export const SELECTABLE_ADMIN_BRANDS: string[] = [
  'Apple',
  'Samsung',
  'Xiaomi',
  'Anker',
  'Green Lion',
  'JBL',
  'Sony',
  'Huawei',
  'Honor',
  'Infinix',
  'Tecno',
  'Oppo',
  'Vivo',
  'Baseus',
  'UGREEN',
  'Hoco',
  'Oraimo',
  'Logitech',
  'Razer',
  'HyperX',
  'DJI',
  'Kingston',
  'SanDisk',
  'TP-Link',
  'ACEFAST',
  'FONENG',
  'YESIDO',
  'DOOGEE',
  'LITO',
];

export interface AdminDeniedAccount {
  email: string;
  uid: string;
  reason: 'unauthorized' | 'deactivated';
  displayName?: string | null;
}

export interface AdminLoginResult {
  success: boolean;
  denied?: boolean;
  popupBlocked?: boolean;
  errorEn?: string;
  errorAr?: string;
}

interface AdminContextType {
  user: AdminUser | null;
  deniedAccount: AdminDeniedAccount | null;
  isAuthenticated: boolean;
  loading: boolean;
  permissions: AdminPermission[];
  redirectAuthError: { en: string; ar: string } | null;
  clearRedirectAuthError: () => void;
  login: (usernameOrEmail: string, password: string) => Promise<AdminLoginResult>;
  loginWithGoogle: (options?: { useRedirect?: boolean }) => Promise<AdminLoginResult>;
  switchAccount: () => Promise<void>;
  sendPasswordReset: (
    emailOrUsername: string
  ) => Promise<{ success: boolean; messageEn: string; messageAr: string }>;
  logout: (reason?: AdminLogoutReason) => Promise<void>;
  hasRole: (roles: AdminRole[]) => boolean;
  hasPermission: (required: AdminPermission | AdminPermission[]) => boolean;
  requirePermission: (
    required: AdminPermission | AdminPermission[],
    actionContext: {
      actionEn: string;
      actionAr?: string;
      requiredRoles?: AdminRole[];
      reasonEn?: string;
      reasonAr?: string;
    }
  ) => boolean;
  reportPermissionDenied: (
    input: Omit<BuildPermissionDeniedInput, 'currentUser'>
  ) => PermissionDeniedDetail;
  changePassword: (
    currentPass: string,
    newPass: string,
    confirmPass: string
  ) => Promise<{ success: boolean; messageEn: string; messageAr: string }>;
  selectableBrands: string[];
  sessionRemainingMs: number;
  showTimeoutWarning: boolean;
  extendSession: () => void;
  logoutReason: AdminLogoutReason | null;
  dismissLogoutReason: () => void;
}

const AdminContext = createContext<AdminContextType | undefined>(undefined);

function clearLocalAdminStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('arnaout_admin_user');
    localStorage.removeItem(ADMIN_LAST_ACTIVITY_STORAGE_KEY);
    purgeLegacyAdminAuthStorage();
  } catch {
    // ignore storage errors
  }
}

export const AdminProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Never pre-authenticate from localStorage; wait for Firebase Auth state listener.
  const [user, setUser] = useState<AdminUser | null>(null);
  const [deniedAccount, setDeniedAccount] = useState<AdminDeniedAccount | null>(null);
  const [redirectAuthError, setRedirectAuthError] = useState<{ en: string; ar: string } | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [sessionRemainingMs, setSessionRemainingMs] = useState<number>(ADMIN_SESSION_TIMEOUT_MS);
  const [showTimeoutWarning, setShowTimeoutWarning] = useState<boolean>(false);
  const [logoutReason, setLogoutReason] = useState<AdminLogoutReason | null>(null);

  const userRef = useRef<AdminUser | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const lastThrottleWriteRef = useRef<number>(0);
  const logoutGuardRef = useRef<boolean>(false);
  const authEpochRef = useRef<number>(0);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const stampActivity = useCallback((now: number = Date.now()) => {
    lastActivityRef.current = now;
    lastThrottleWriteRef.current = now;
    if (typeof window !== 'undefined') {
      safeStorageSetItem(window.localStorage, ADMIN_LAST_ACTIVITY_STORAGE_KEY, String(now));
    }
    setSessionRemainingMs(ADMIN_SESSION_TIMEOUT_MS);
    setShowTimeoutWarning(false);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (user) {
      safeStorageSetItem(window.localStorage, 'arnaout_admin_user', JSON.stringify(user));
    } else {
      clearLocalAdminStorage();
    }
  }, [user]);

  useEffect(() => {
    purgeLegacyAdminAuthStorage();
    registerFirebaseIdTokenProvider(() =>
      auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(null)
    );
    return () => {
      registerFirebaseIdTokenProvider(null);
    };
  }, []);

  const logout = useCallback(async (reason: AdminLogoutReason = 'manual'): Promise<void> => {
    if (logoutGuardRef.current) return;
    logoutGuardRef.current = true;
    authEpochRef.current += 1;

    const signingOutUser = userRef.current;
    if (signingOutUser) {
      if (reason === 'inactivity') {
        recordAdminActivity({
          action: 'auth_session_timeout',
          titleEn: 'Administrator session timed out due to inactivity',
          titleAr: 'انتهت جلسة المدير تلقائياً بسبب عدم النشاط',
          category: 'security',
          severity: 'warning',
          target: `Admin Portal (${signingOutUser.username})`,
          details: 'Automatic 15-minute inactivity auto-logout enforced.',
          actor: {
            name: signingOutUser.name,
            username: signingOutUser.username,
            role: signingOutUser.role,
            email: signingOutUser.email,
          },
          source: 'client',
        }).catch(() => {});
      } else {
        recordAdminActivity({
          action: 'auth_logout',
          titleEn: 'Administrator signed out',
          titleAr: 'تم تسجيل خروج المدير',
          category: 'security',
          severity: 'info',
          target: `Admin Portal (${signingOutUser.username})`,
          details: 'Admin portal Firebase session terminated by user.',
          actor: {
            name: signingOutUser.name,
            username: signingOutUser.username,
            role: signingOutUser.role,
            email: signingOutUser.email,
          },
          source: 'client',
        }).catch(() => {});
      }
    }

    setUser(null);
    setDeniedAccount(null);
    setLoading(false);
    setShowTimeoutWarning(false);
    setSessionRemainingMs(0);
    setLogoutReason(
      reason === 'inactivity' || reason === 'session_expired' ? reason : null
    );
    clearLocalAdminStorage();
    clearAdminApiToken();

    await Promise.allSettled([
      logoutAdminSession(),
      signOut(auth),
    ]);
  }, []);

  const switchAccount = useCallback(async (): Promise<void> => {
    authEpochRef.current += 1;
    logoutGuardRef.current = false;
    setUser(null);
    setDeniedAccount(null);
    setRedirectAuthError(null);
    setShowTimeoutWarning(false);
    setSessionRemainingMs(0);
    setLogoutReason(null);
    clearLocalAdminStorage();
    clearAdminApiToken();
    await Promise.allSettled([logoutAdminSession(), signOut(auth)]);
    setLoading(false);
  }, []);

  const extendSession = useCallback(() => {
    if (!userRef.current) return;
    stampActivity(Date.now());
  }, [stampActivity]);

  const dismissLogoutReason = useCallback(() => {
    setLogoutReason(null);
  }, []);

  const clearRedirectAuthError = useCallback(() => {
    setRedirectAuthError(null);
  }, []);

  // Automatically clear UI session if backend API reports 401 session expiration
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleApiSessionExpired = () => {
      if (!userRef.current) return;
      void logout('session_expired');
    };
    window.addEventListener(ADMIN_SESSION_EXPIRED_EVENT, handleApiSessionExpired);
    return () => {
      window.removeEventListener(ADMIN_SESSION_EXPIRED_EVENT, handleApiSessionExpired);
    };
  }, [logout]);

  // 15-minute inactivity session timer, activity listeners, visibility & cross-tab sync
  useEffect(() => {
    if (!user) {
      setShowTimeoutWarning(false);
      return;
    }

    logoutGuardRef.current = false;

    const evaluateTimer = (now: number = Date.now()) => {
      if (!userRef.current) return;
      const storedTs = parseStoredActivityTimestamp(
        typeof window !== 'undefined'
          ? window.localStorage.getItem(ADMIN_LAST_ACTIVITY_STORAGE_KEY)
          : null
      );
      const effectiveLastActivity = storedTs ?? lastActivityRef.current;
      lastActivityRef.current = effectiveLastActivity;

      const state = computeSessionTimerState({
        lastActivityAt: effectiveLastActivity,
        now,
      });

      setSessionRemainingMs(state.remainingMs);
      setShowTimeoutWarning(state.showWarning);

      if (state.isExpired) {
        void logout('inactivity');
      }
    };

    evaluateTimer(Date.now());

    const handleUserActivity = () => {
      if (!userRef.current) return;
      const now = Date.now();
      const storedTs = parseStoredActivityTimestamp(
        window.localStorage.getItem(ADMIN_LAST_ACTIVITY_STORAGE_KEY)
      );
      const currentLastActivity = storedTs ?? lastActivityRef.current;
      const currentState = computeSessionTimerState({
        lastActivityAt: currentLastActivity,
        now,
      });

      if (shouldPausePassiveActivityReset(currentState)) {
        return;
      }

      if (shouldRecordActivityUpdate(lastThrottleWriteRef.current, now, ADMIN_ACTIVITY_THROTTLE_MS)) {
        stampActivity(now);
      }
    };

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      evaluateTimer(Date.now());
    };

    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === 'arnaout_admin_user' && e.newValue === null) {
        setUser(null);
        setShowTimeoutWarning(false);
        return;
      }
      if (e.key === ADMIN_LAST_ACTIVITY_STORAGE_KEY) {
        evaluateTimer(Date.now());
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
      'pointerdown',
    ];

    activityEvents.forEach((evt) => {
      window.addEventListener(evt, handleUserActivity, { passive: true });
    });
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('storage', handleStorageSync);

    const intervalId = window.setInterval(() => {
      evaluateTimer(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, handleUserActivity);
      });
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, [user, logout, stampActivity]);

  // Firebase Auth state listener guarding the Admin Portal route
  useEffect(() => {
    let isEffectCancelled = false;

    getRedirectResult(auth).catch((err) => {
      if (!isEffectCancelled) {
        const mapped = mapFirebaseAuthError(err);
        setRedirectAuthError({ en: mapped.messageEn, ar: mapped.messageAr });
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      const eventEpoch = authEpochRef.current;

      if (!fbUser) {
        if (!isEffectCancelled) {
          setUser(null);
          setDeniedAccount(null);
          clearAdminApiToken();
          clearLocalAdminStorage();
          setShowTimeoutWarning(false);
          setLoading(false);
        }
        return;
      }

      if (logoutGuardRef.current) {
        if (!isEffectCancelled) {
          setLoading(false);
        }
        return;
      }

      // Enforce 15-minute inactivity timeout across reloads
      const storedActivityTs =
        typeof window !== 'undefined'
          ? parseStoredActivityTimestamp(localStorage.getItem(ADMIN_LAST_ACTIVITY_STORAGE_KEY))
          : null;
      if (storedActivityTs !== null) {
        const timerState = computeSessionTimerState({
          lastActivityAt: storedActivityTs,
          now: Date.now(),
        });
        if (timerState.isExpired) {
          if (!isEffectCancelled) {
            setUser(null);
            clearAdminApiToken();
            clearLocalAdminStorage();
            setLogoutReason('inactivity');
            setLoading(false);
          }
          await Promise.allSettled([logoutAdminSession(), signOut(auth)]);
          return;
        }
      }

      try {
        const access = await lookupFirestoreAdminAccess(fbUser.uid).catch(() => ({
          profile: null,
          isNonAdminCustomer: false,
        }));
        if (isEffectCancelled || logoutGuardRef.current || authEpochRef.current !== eventEpoch) {
          return;
        }

        const firestoreProfile = access.profile;
        const adminProfile = access.isNonAdminCustomer
          ? null
          : buildAdminUserFromFirebaseUser(fbUser, firestoreProfile);

        if (!adminProfile || firestoreProfile?.isActive === false) {
          const isDeactivated = firestoreProfile?.isActive === false;
          setUser(null);
          clearAdminApiToken();
          clearLocalAdminStorage();
          setDeniedAccount({
            email: fbUser.email || '(no email)',
            uid: fbUser.uid,
            reason: isDeactivated ? 'deactivated' : 'unauthorized',
            displayName: fbUser.displayName,
          });
          await Promise.allSettled([logoutAdminSession()]);

          if (isDeactivated) {
            emitPermissionDenied({
              source: 'ui_guard',
              requiredPermissions: ['full_admin'],
              actionEn: 'Access Central Management & Secure Control Portal',
              actionAr: 'الدخول إلى بوابة الإدارة المركزية',
              reasonEn: 'This administrator account is currently deactivated (isActive: false).',
              reasonAr: 'تم تعطيل حساب المدير هذا في قاعدة البيانات.',
              currentUser: {
                username: firestoreProfile.username,
                name: firestoreProfile.name,
                email: firestoreProfile.email,
                role: firestoreProfile.role,
                permissions: firestoreProfile.permissions,
              },
            });
          }
          return;
        }

        const isSuperAccount =
          isBootstrappedAdminEmail(fbUser.email) ||
          isUidInAdminAllowlist(fbUser.uid) ||
          adminProfile.role === 'super_admin';

        logoutGuardRef.current = false;
        setDeniedAccount(null);
        setRedirectAuthError(null);
        setLogoutReason(null);
        if (!storedActivityTs) {
          stampActivity(Date.now());
        }

        if (isSuperAccount) {
          await Promise.all([
            exchangeFirebaseIdTokenForAdminSession(() => fbUser.getIdToken()).catch(() => false),
            syncSignedInSuperAdminProfile(fbUser).catch(() => false),
          ]);
        }

        if (isEffectCancelled || logoutGuardRef.current || authEpochRef.current !== eventEpoch) {
          return;
        }
        setUser(adminProfile);
        fetchAdminActivityLogs().catch(() => {});
      } finally {
        if (!isEffectCancelled) {
          setLoading(false);
        }
      }
    });

    return () => {
      isEffectCancelled = true;
      unsubscribe();
    };
  }, [stampActivity]);

  const login = async (
    usernameOrEmail: string,
    password: string
  ): Promise<AdminLoginResult> => {
    const resolvedEmail = resolveFirebaseAdminLoginEmail(usernameOrEmail);
    if (!resolvedEmail) {
      return {
        success: false,
        errorEn: 'Please enter a valid admin email address or username (AlAA).',
        errorAr: 'يرجى إدخال البريد الإلكتروني أو اسم المستخدم (AlAA).',
      };
    }

    if (!password) {
      return {
        success: false,
        errorEn: 'Please enter your administrator password.',
        errorAr: 'يرجى إدخال كلمة مرور المدير.',
      };
    }

    purgeLegacyAdminAuthStorage();
    logoutGuardRef.current = false;
    const attemptEpoch = ++authEpochRef.current;

    try {
      const credential = await signInWithEmailAndPassword(auth, resolvedEmail, password);
      const fbUser = credential.user;

      if (logoutGuardRef.current || authEpochRef.current !== attemptEpoch) {
        return { success: false };
      }

      const access = await lookupFirestoreAdminAccess(fbUser.uid).catch(() => ({
        profile: null,
        isNonAdminCustomer: false,
      }));
      if (logoutGuardRef.current || authEpochRef.current !== attemptEpoch) {
        return { success: false };
      }

      const firestoreProfile = access.profile;
      if (firestoreProfile?.isActive === false) {
        await Promise.allSettled([logoutAdminSession(), signOut(auth)]);
        setUser(null);
        clearAdminApiToken();
        clearLocalAdminStorage();
        return {
          success: false,
          errorEn: 'This administrator account has been deactivated in Firestore.',
          errorAr: 'تم تعطيل حساب المدير هذا في قاعدة البيانات.',
        };
      }

      const adminProfile = access.isNonAdminCustomer
        ? null
        : buildAdminUserFromFirebaseUser(fbUser, firestoreProfile);

      if (!adminProfile) {
        await Promise.allSettled([logoutAdminSession(), signOut(auth)]);
        setUser(null);
        clearAdminApiToken();
        clearLocalAdminStorage();
        return {
          success: false,
          errorEn: 'This Firebase account is not authorized for Central Management Portal access.',
          errorAr: 'هذا الحساب غير مصرح له بالدخول إلى بوابة الإدارة المركزية.',
        };
      }

      setLogoutReason(null);
      stampActivity(Date.now());
      setUser(adminProfile);
      setLoading(false);

      if (isBootstrappedAdminEmail(fbUser.email) || adminProfile.role === 'super_admin') {
        await Promise.all([
          exchangeFirebaseIdTokenForAdminSession(() => fbUser.getIdToken()).catch(() => false),
          syncSignedInSuperAdminProfile(fbUser).catch(() => false),
        ]);
      }

      fetchAdminActivityLogs().catch(() => {});
      recordAdminActivity({
        action: 'auth_login_success',
        titleEn: `Administrator signed in (${adminProfile.username})`,
        titleAr: `تم تسجيل دخول المدير (${adminProfile.username}) عبر Firebase`,
        category: 'security',
        severity: 'info',
        target: `Admin Portal (${adminProfile.email || adminProfile.username})`,
        details: 'Verified Firebase Authentication Email/Password sign-in succeeded.',
        actor: {
          name: adminProfile.name,
          username: adminProfile.username,
          role: adminProfile.role,
          email: adminProfile.email,
        },
        source: 'client',
      }).catch(() => {});

      return { success: true };
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      clearAdminApiToken();
      return {
        success: false,
        errorEn: mapped.messageEn,
        errorAr: mapped.messageAr,
      };
    }
  };

  const loginWithGoogle = async (options?: {
    useRedirect?: boolean;
  }): Promise<AdminLoginResult> => {
    try {
      logoutGuardRef.current = false;
      setRedirectAuthError(null);
      const attemptEpoch = ++authEpochRef.current;

      // Preserve intended internal /admin redirect target across popup/redirect auth flows
      if (typeof window !== 'undefined') {
        const searchParams = new URLSearchParams(window.location.search);
        const explicitRedirect = extractAdminRedirectTarget(searchParams.get('redirect'));
        const currentAdminPath = extractAdminRedirectTarget(window.location.pathname);
        if (explicitRedirect) {
          savePendingAdminRedirect(explicitRedirect);
        } else if (currentAdminPath && currentAdminPath !== '/admin/login') {
          savePendingAdminRedirect(currentAdminPath);
        } else {
          savePendingAdminRedirect('/admin/dashboard');
        }
      }

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      if (options?.useRedirect) {
        await signInWithRedirect(auth, provider);
        return { success: true };
      }

      const result = await signInWithPopup(auth, provider);
      const fbUser = result.user;
      if (!fbUser) {
        return {
          success: false,
          errorEn: 'Google Sign-In did not return an authenticated user.',
          errorAr: 'لم يتم استلام بيانات المستخدم من Google.',
        };
      }

      if (logoutGuardRef.current || authEpochRef.current !== attemptEpoch) {
        return { success: false };
      }

      const access = await lookupFirestoreAdminAccess(fbUser.uid).catch(() => ({
        profile: null,
        isNonAdminCustomer: false,
      }));
      if (logoutGuardRef.current || authEpochRef.current !== attemptEpoch) {
        return { success: false };
      }

      const firestoreProfile = access.profile;
      if (firestoreProfile?.isActive === false) {
        setUser(null);
        clearAdminApiToken();
        clearLocalAdminStorage();
        setDeniedAccount({
          email: fbUser.email || '(no email)',
          uid: fbUser.uid,
          reason: 'deactivated',
          displayName: fbUser.displayName,
        });
        await Promise.allSettled([logoutAdminSession()]);
        return {
          success: false,
          denied: true,
          errorEn: 'This administrator account is currently deactivated (isActive: false).',
          errorAr: 'تم تعطيل حساب المدير هذا في قاعدة البيانات.',
        };
      }

      const adminProfile = access.isNonAdminCustomer
        ? null
        : buildAdminUserFromFirebaseUser(fbUser, firestoreProfile);

      if (!adminProfile) {
        setUser(null);
        clearAdminApiToken();
        clearLocalAdminStorage();
        setDeniedAccount({
          email: fbUser.email || '(no email)',
          uid: fbUser.uid,
          reason: 'unauthorized',
          displayName: fbUser.displayName,
        });
        await Promise.allSettled([logoutAdminSession()]);
        return {
          success: false,
          denied: true,
          errorEn: 'This Google account is not authorized for administrator access.',
          errorAr: 'حساب Google هذا غير مصرح له بالدخول إلى لوحة الإدارة.',
        };
      }

      logoutGuardRef.current = false;
      setDeniedAccount(null);
      setLogoutReason(null);
      stampActivity(Date.now());
      setUser(adminProfile);
      setLoading(false);

      if (
        isBootstrappedAdminEmail(fbUser.email) ||
        isUidInAdminAllowlist(fbUser.uid) ||
        adminProfile.role === 'super_admin'
      ) {
        await Promise.all([
          exchangeFirebaseIdTokenForAdminSession(() => fbUser.getIdToken()).catch(() => false),
          syncSignedInSuperAdminProfile(fbUser).catch(() => false),
        ]);
      }

      fetchAdminActivityLogs().catch(() => {});
      recordAdminActivity({
        action: 'auth_login_success',
        titleEn: 'Administrator signed in via Google SSO',
        titleAr: 'تم تسجيل دخول المدير عبر Google SSO',
        category: 'security',
        severity: 'info',
        target: `Admin Portal (${adminProfile.email || adminProfile.username})`,
        details: 'Verified Google Firebase SSO authentication completed.',
        actor: {
          name: adminProfile.name,
          username: adminProfile.username,
          role: adminProfile.role,
          email: adminProfile.email,
        },
        source: 'client',
      }).catch(() => {});
      return { success: true };
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      return {
        success: false,
        popupBlocked: mapped.code === 'auth/popup-blocked',
        errorEn: mapped.messageEn,
        errorAr: mapped.messageAr,
      };
    }
  };

  const sendPasswordReset = async (
    emailOrUsername: string
  ): Promise<{ success: boolean; messageEn: string; messageAr: string }> => {
    const resolvedEmail = resolveFirebaseAdminLoginEmail(emailOrUsername);
    if (!resolvedEmail) {
      return {
        success: false,
        messageEn: 'Please enter a valid administrator email address or username (AlAA).',
        messageAr: 'يرجى إدخال البريد الإلكتروني للمدير أو اسم المستخدم (AlAA).',
      };
    }

    try {
      await sendPasswordResetEmail(auth, resolvedEmail);
      return {
        success: true,
        messageEn: `Firebase password reset email sent to ${resolvedEmail}. Please check your inbox.`,
        messageAr: `تم إرسال رابط إعادة تعيين كلمة المرور من Firebase إلى ${resolvedEmail}. يرجى التحقق من بريدك الإلكتروني.`,
      };
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      return {
        success: false,
        messageEn: mapped.messageEn,
        messageAr: mapped.messageAr,
      };
    }
  };

  const permissions = getEffectivePermissions(user);

  const hasRole = (allowedRoles: AdminRole[]): boolean => {
    return hasAdminRole(user, allowedRoles);
  };

  const hasPermission = (required: AdminPermission | AdminPermission[]): boolean => {
    return hasAdminPermission(user, required);
  };

  const requirePermission = (
    required: AdminPermission | AdminPermission[],
    actionContext: {
      actionEn: string;
      actionAr?: string;
      requiredRoles?: AdminRole[];
      reasonEn?: string;
      reasonAr?: string;
    }
  ): boolean => {
    return guardActionWithPermission({
      user,
      required,
      ...actionContext,
    });
  };

  const reportPermissionDenied = (
    input: Omit<BuildPermissionDeniedInput, 'currentUser'>
  ): PermissionDeniedDetail => {
    return emitPermissionDenied({
      ...input,
      currentUser: user
        ? {
            username: user.username,
            name: user.name,
            role: user.role,
            permissions: user.permissions,
          }
        : null,
    });
  };

  const handleChangePassword = async (
    currentPass: string,
    newPass: string,
    confirmPass: string
  ) => {
    const currentFbUser = auth.currentUser;
    const isFirebasePasswordUser = Boolean(
      currentFbUser?.email &&
        currentFbUser.providerData?.some((provider) => provider.providerId === 'password')
    );

    if (isFirebasePasswordUser && currentFbUser?.email) {
      if (!currentPass) {
        return {
          success: false,
          messageEn: 'Current password is required.',
          messageAr: 'يرجى إدخال كلمة المرور الحالية.',
        };
      }
      if (newPass !== confirmPass) {
        return {
          success: false,
          messageEn: 'New password and confirmation do not match.',
          messageAr: 'كلمة المرور الجديدة وتأكيدها غير متطابقين.',
        };
      }
      if (currentPass === newPass) {
        return {
          success: false,
          messageEn: 'New password must be different from current password.',
          messageAr: 'يجب أن تكون كلمة المرور الجديدة مختلفة عن كلمة المرور الحالية.',
        };
      }
      const strength = evaluatePasswordStrength(newPass);
      if (strength.score < 2 || !strength.hasMinLength) {
        return {
          success: false,
          messageEn: 'New password does not meet security requirements: ' + strength.feedbackEn.join(', '),
          messageAr: 'كلمة المرور الجديدة لا تستوفي متطلبات الأمان المطلوبة: ' + strength.feedbackAr.join('، '),
        };
      }

      try {
        const credential = EmailAuthProvider.credential(currentFbUser.email, currentPass);
        await reauthenticateWithCredential(currentFbUser, credential);
        await updatePassword(currentFbUser, newPass);
        fetchAdminActivityLogs().catch(() => {});
        return {
          success: true,
          messageEn: 'Firebase Administrator password updated successfully.',
          messageAr: 'تم تحديث كلمة مرور المدير في Firebase بنجاح.',
        };
      } catch (err) {
        const mapped = mapFirebaseAuthError(err);
        return {
          success: false,
          messageEn: mapped.messageEn,
          messageAr: mapped.messageAr,
        };
      }
    }

    const actorMeta = user
      ? {
          name: user.name,
          username: user.username,
          role: user.role,
          email: user.email,
        }
      : undefined;
    const res = await changeAdminPassword(currentPass, newPass, confirmPass, actorMeta);
    fetchAdminActivityLogs().catch(() => {});
    return res;
  };

  return (
    <AdminContext.Provider
      value={{
        user,
        deniedAccount,
        isAuthenticated: !!user,
        loading,
        permissions,
        redirectAuthError,
        clearRedirectAuthError,
        login,
        loginWithGoogle,
        switchAccount,
        sendPasswordReset,
        logout,
        hasRole,
        hasPermission,
        requirePermission,
        reportPermissionDenied,
        changePassword: handleChangePassword,
        selectableBrands: SELECTABLE_ADMIN_BRANDS,
        sessionRemainingMs,
        showTimeoutWarning,
        extendSession,
        logoutReason,
        dismissLogoutReason,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
};

export const useAdmin = () => {
  const context = useContext(AdminContext);
  if (!context) {
    throw new Error('useAdmin must be used within an AdminProvider');
  }
  return context;
};
