import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ArrowLeft, LogOut, ShieldAlert } from 'lucide-react';
import { auth } from '../../firebase';
import { useAdmin } from '../../context/AdminContext';
import { useShop } from '../../context/ShopContext';
import { AdminLogin } from './AdminLogin';
import { StoreLogo } from '../StoreLogo';
import { resolveAdminRouteGate } from '../../utils/firebaseAuthHelpers';

interface AdminGuardProps {
  children: React.ReactNode;
  firebaseReady?: boolean;
  firebaseUserActive?: boolean;
}

export const AdminGuard: React.FC<AdminGuardProps> = ({
  children,
  firebaseReady,
  firebaseUserActive,
}) => {
  const { isAuthenticated, deniedAccount, loading, switchAccount } = useAdmin();
  const { lang, setCurrentView } = useShop();
  const isAr = lang === 'ar';
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [internalReady, setInternalReady] = useState(false);
  const [internalUserActive, setInternalUserActive] = useState<boolean>(() =>
    Boolean(auth.currentUser)
  );

  const usesExternalAuthState =
    firebaseReady !== undefined && firebaseUserActive !== undefined;

  useEffect(() => {
    if (usesExternalAuthState) return;
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setInternalUserActive(Boolean(fbUser));
      setInternalReady(true);
    });
    return () => unsubscribe();
  }, [usesExternalAuthState]);

  const effectiveReady = usesExternalAuthState ? firebaseReady : internalReady;
  const effectiveUserActive = usesExternalAuthState
    ? firebaseUserActive
    : internalUserActive;

  const fullyAuthenticated = isAuthenticated && effectiveUserActive;
  const routeGate = resolveAdminRouteGate(
    fullyAuthenticated,
    loading || !effectiveReady,
    Boolean(deniedAccount)
  );

  const handleSwitchAccount = async () => {
    setSwitchingAccount(true);
    try {
      await switchAccount();
    } finally {
      setSwitchingAccount(false);
    }
  };

  // 1. Wait for Firebase Auth session hydration (prevents flash or premature redirect)
  if (routeGate === 'loading') {
    return (
      <div
        data-testid="admin-auth-loading"
        className="min-h-[100dvh] w-full bg-[#F5F8FC] flex items-center justify-center px-4 py-16"
      >
        <div className="w-full max-w-sm bg-white border border-[#DCE5F0] rounded-3xl p-8 shadow-[0_10px_30px_-5px_rgba(0,122,255,0.08)] flex flex-col items-center gap-4 text-center">
          <div className="w-9 h-9 rounded-full border-3 border-[#007AFF] border-t-transparent animate-spin" />
          <p className="text-xs font-semibold text-[#64748B]">
            {isAr
              ? 'جاري التحقق من جلسة مدير ON AlAA STORE...'
              : 'Checking AlAA STORE admin session...'}
          </p>
        </div>
      </div>
    );
  }

  // 2. Signed in, but email/UID is not authorized (or deactivated)
  if (routeGate === 'denied' && deniedAccount) {
    const isDeactivated = deniedAccount.reason === 'deactivated';
    return (
      <div className="min-h-[100dvh] w-full py-16 bg-[#F5F8FC] flex items-center justify-center px-4 relative overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[30rem] h-[30rem] bg-red-200/25 blur-[120px] rounded-full pointer-events-none" />
        <main className="w-full max-w-md relative z-10">
          <button
            type="button"
            onClick={() => setCurrentView('home')}
            className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-[#64748B] hover:text-[#007AFF] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>{isAr ? 'العودة للمتجر الرئيسي' : 'Back to Storefront'}</span>
          </button>

          <div
            role="alert"
            data-testid="admin-access-denied"
            className="bg-white border border-red-200 rounded-3xl p-6 sm:p-8 shadow-[0_10px_30px_-5px_rgba(220,38,38,0.08)] space-y-5 text-center"
          >
            <div className="flex flex-col items-center gap-3">
              <StoreLogo size="md" adminMode={true} showTagline={false} forceLight={true} />
              <div className="w-14 h-14 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center text-[#DC2626]">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <h1 className="text-lg font-extrabold text-[#172033]">
                {isAr ? 'تم رفض الوصول' : 'Access Denied'}
              </h1>
              <p className="text-xs text-[#64748B] leading-relaxed">
                {isDeactivated
                  ? isAr
                    ? 'تم تعطيل حساب المدير هذا في نظام ON AlAA STORE. تواصل مع المالك لإعادة تفعيل الصلاحيات.'
                    : 'This administrator account is currently deactivated. Contact the store owner to restore access.'
                  : isAr
                  ? 'هذا الحساب غير مصرح له بالدخول إلى لوحة الإدارة. يرجى تسجيل الخروج واختيار حساب المدير المصرح به.'
                  : 'This Google account is not authorized to access the AlAA STORE Admin Dashboard. Please sign out and switch to an authorized admin account.'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#DCE5F0] text-left rtl:text-right">
              <p className="text-[11px] font-semibold text-[#64748B] mb-1">
                {isAr ? 'الحساب المسجل دخوله حالياً:' : 'Currently signed in as:'}
              </p>
              <p className="text-xs font-mono font-bold text-[#172033] break-all">
                {deniedAccount.email}
              </p>
            </div>

            <button
              type="button"
              disabled={switchingAccount}
              onClick={handleSwitchAccount}
              data-testid="admin-switch-account-btn"
              className="w-full py-3 px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white font-bold text-xs shadow-md shadow-red-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>
                {switchingAccount
                  ? isAr
                    ? 'جاري تسجيل الخروج...'
                    : 'Signing out...'
                  : isAr
                  ? 'تسجيل الخروج / تبديل الحساب'
                  : 'Sign out / Switch account'}
              </span>
            </button>
          </div>
        </main>
      </div>
    );
  }

  // 3. Not signed in yet -> Render Admin Google Sign-In screen directly on /admin
  if (routeGate === 'login') {
    return <AdminLogin />;
  }

  // 4. Signed in AND authorized -> Render the Admin Dashboard
  return <>{children}</>;
};

export default AdminGuard;
