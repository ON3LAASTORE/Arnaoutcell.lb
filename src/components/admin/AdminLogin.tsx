import React, { useState } from 'react';
import { useAdmin } from '../../context/AdminContext';
import { useShop } from '../../context/ShopContext';
import {
  readDesignatedAdminEmail,
  resolveFirebaseAdminLoginEmail,
} from '../../utils/firebaseAuthHelpers';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Key,
  Lock,
  Mail,
  RefreshCw,
  Shield,
  User,
  X,
} from 'lucide-react';
import { StoreLogo } from '../StoreLogo';

type AdminAuthViewMode = 'login' | 'forgot';

export const AdminLogin: React.FC = () => {
  const {
    login,
    loginWithGoogle,
    sendPasswordReset,
    logoutReason,
    dismissLogoutReason,
    redirectAuthError,
    clearRedirectAuthError,
  } = useAdmin();
  const { lang, setCurrentView } = useShop();
  const isAr = lang === 'ar';

  const [mode, setMode] = useState<AdminAuthViewMode>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [error, setError] = useState('');
  const [showRedirectFallback, setShowRedirectFallback] = useState(false);
  const [successNotice, setSuccessNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const designatedAdminEmail = readDesignatedAdminEmail();
  const resolvedLoginEmail = resolveFirebaseAdminLoginEmail(identifier);
  const isAlaaAlias = identifier.trim().toLowerCase() === 'alaa';

  const switchMode = (nextMode: AdminAuthViewMode) => {
    setMode(nextMode);
    setError('');
    setSuccessNotice('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessNotice('');
    dismissLogoutReason();

    if (!resolvedLoginEmail) {
      setError(
        isAr
          ? 'يرجى إدخال البريد الإلكتروني للمدير أو اسم المستخدم (AlAA).'
          : 'Please enter a valid admin email address or username (AlAA).'
      );
      return;
    }

    if (!password) {
      setError(
        isAr ? 'يرجى إدخال كلمة المرور.' : 'Please enter your administrator password.'
      );
      return;
    }

    setLoading(true);
    try {
      const result = await login(identifier, password);
      if (!result.success) {
        setError(
          (isAr ? result.errorAr : result.errorEn) ||
            (isAr
              ? 'بيانات الدخول غير صحيحة. يرجى التحقق من البريد الإلكتروني وكلمة المرور.'
              : 'Invalid credentials. Please verify your email and password.')
        );
      }
    } catch {
      setError(
        isAr
          ? 'حدث خطأ أثناء المصادقة عبر Firebase. يرجى المحاولة مرة أخرى.'
          : 'Authentication error occurred. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRequestResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessNotice('');

    if (!recoveryIdentifier.trim()) {
      setError(
        isAr
          ? 'يرجى إدخال البريد الإلكتروني للمدير أو اسم المستخدم (AlAA).'
          : 'Please enter the administrator email address or username (AlAA).'
      );
      return;
    }

    setLoading(true);
    try {
      const res = await sendPasswordReset(recoveryIdentifier);
      if (!res.success) {
        setError(isAr ? res.messageAr : res.messageEn);
        return;
      }
      setSuccessNotice(isAr ? res.messageAr : res.messageEn);
      setMode('login');
    } catch {
      setError(
        isAr
          ? 'تعذر إرسال رابط إعادة تعيين كلمة المرور. يرجى المحاولة لاحقاً.'
          : 'Unable to send password reset email. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full py-16 bg-[#F5F8FC] flex items-center justify-center px-4 relative overflow-hidden">
      {/* Subtle Background Ambient Gradient */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[32rem] h-[32rem] bg-[#007AFF]/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-80 h-80 bg-blue-100/60 blur-[90px] rounded-full pointer-events-none" />

      <main className="w-full max-w-md relative z-10">
        <button
          type="button"
          onClick={() => setCurrentView('home')}
          className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-[#64748B] hover:text-[#007AFF] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{isAr ? 'العودة للمتجر الرئيسي' : 'Back to Storefront'}</span>
        </button>

        <div className="bg-white border border-[#DCE5F0] rounded-3xl p-6 sm:p-8 shadow-[0_10px_30px_-5px_rgba(0,122,255,0.08)] space-y-6">
          <div className="text-center space-y-3 flex flex-col items-center">
            <StoreLogo size="lg" adminMode={true} showTagline={false} forceLight={true} />
            <h1 className="text-xs font-medium text-[#64748B]">
              {mode === 'login'
                ? isAr
                  ? 'بوابة الإدارة المركزية والتحكم الآمن بالمتجر'
                  : 'Central Management & Secure Control Portal'
                : isAr
                ? 'استعادة كلمة مرور المدير عبر Firebase Authentication'
                : 'Administrator Password Reset via Firebase'}
            </h1>
          </div>

          {(logoutReason === 'inactivity' || logoutReason === 'session_expired') &&
            mode === 'login' && (
              <div
                role="status"
                data-testid="session-timeout-notice"
                className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-[#92400E] text-xs font-medium flex items-start justify-between gap-2.5"
              >
                <div className="flex items-start gap-2">
                  <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                  <span>
                    {logoutReason === 'session_expired'
                      ? isAr
                        ? 'انتهت صلاحية جلسة المدير الآمنة. يرجى تسجيل الدخول مجدداً للمتابعة.'
                        : 'Your administrator session has expired or needs re-verification. Please sign in again to continue.'
                      : isAr
                      ? 'تم تسجيل خروجك تلقائياً بعد 15 دقيقة من عدم النشاط لحماية حساب المدير. يرجى تسجيل الدخول للمتابعة.'
                      : 'Your administrator session timed out after 15 minutes of inactivity. Please sign in again to continue.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={dismissLogoutReason}
                  aria-label={isAr ? 'إغلاق التنبيه' : 'Dismiss timeout notice'}
                  className="text-[#B45309] hover:text-[#78350F] shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

          {successNotice && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#16A34A] text-xs font-medium flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successNotice}</span>
            </div>
          )}

          {(error || redirectAuthError) && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-[#DC2626] text-xs text-center font-medium space-y-2"
            >
              <p>{error || (isAr ? redirectAuthError?.ar : redirectAuthError?.en)}</p>
              {showRedirectFallback && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setLoading(true);
                    setError('');
                    clearRedirectAuthError();
                    const res = await loginWithGoogle({ useRedirect: true });
                    if (!res.success && !res.denied) {
                      setError(
                        (isAr ? res.errorAr : res.errorEn) ||
                          (isAr
                            ? 'تعذر بدء تسجيل الدخول عبر إعادة التوجيه.'
                            : 'Unable to start redirect sign-in.')
                      );
                      setLoading(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-[11px] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span>
                    {isAr
                      ? 'المتابعة عبر إعادة التوجيه'
                      : 'Continue with Redirect Sign-In'}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* ==================== MODE 1: FIREBASE SIGN IN ==================== */}
          {mode === 'login' && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-login-username"
                  className="text-xs text-[#172033] font-semibold block mb-1.5"
                >
                  {isAr
                    ? 'البريد الإلكتروني للمدير أو اسم المستخدم (AlAA)'
                    : 'Admin Email or Username (AlAA)'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3.5" />
                  <input
                    id="admin-login-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl pl-10 pr-3 rtl:pl-3 rtl:pr-10 py-2.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 font-mono transition-all"
                    placeholder={`AlAA or ${designatedAdminEmail}`}
                  />
                </div>
                {isAlaaAlias && resolvedLoginEmail && (
                  <p
                    data-testid="login-super-admin-role-hint"
                    className="mt-1.5 text-[11px] font-semibold text-[#007AFF] flex items-center gap-1.5"
                  >
                    <Shield className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isAr
                        ? `سيتم تسجيل الدخول عبر Firebase Authentication للبريد: ${resolvedLoginEmail}`
                        : `Authenticating via Firebase Auth as ${resolvedLoginEmail}`}
                    </span>
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="admin-login-password"
                    className="text-xs text-[#172033] font-semibold"
                  >
                    {isAr ? 'كلمة المرور' : 'Password'}
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-semibold text-[#007AFF] hover:text-[#0066D6] hover:underline cursor-pointer"
                  >
                    {isAr ? 'نسيت كلمة المرور؟' : 'Forgot Password?'}
                  </button>
                </div>
                <div className="relative">
                  <Key className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3.5" />
                  <input
                    id="admin-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl pl-10 pr-10 rtl:pl-10 rtl:pr-10 py-2.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 font-mono transition-all"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rtl:right-auto rtl:left-3 text-[#64748B] hover:text-[#007AFF] cursor-pointer"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-[#007AFF]/25 transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {loading
                    ? isAr
                      ? 'جاري التحقق...'
                      : 'Authenticating...'
                    : isAr
                    ? 'تسجيل الدخول الآمن'
                    : 'Authorize & Sign In'}
                </span>
              </button>

              {/* Divider */}
              <div className="relative my-3 text-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#DCE5F0]" />
                </div>
                <span className="relative bg-white px-2 text-[10px] uppercase font-bold text-[#64748B]">
                  {isAr ? 'أو عبر' : 'Or via'}
                </span>
              </div>

              {/* Google Firebase Auth Sign In */}
              <button
                type="button"
                disabled={loading}
                data-testid="admin-google-signin-btn"
                onClick={async () => {
                  setLoading(true);
                  setError('');
                  setShowRedirectFallback(false);
                  clearRedirectAuthError();
                  dismissLogoutReason();
                  const res = await loginWithGoogle();
                  if (!res.success && !res.denied) {
                    setError(
                      (isAr ? res.errorAr : res.errorEn) ||
                        (isAr
                          ? 'تعذر تسجيل الدخول عبر Google'
                          : 'Google Sign-In was cancelled or failed.')
                    );
                    if (res.popupBlocked) {
                      setShowRedirectFallback(true);
                    }
                  }
                  setLoading(false);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-[#F5F8FC] border border-[#DCE5F0] text-[#172033] font-bold text-xs shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>
                  {isAr ? 'تسجيل الدخول عبر Google' : 'Sign in with Google'}
                </span>
              </button>
            </form>
          )}

          {/* ==================== MODE 2: FIREBASE PASSWORD RESET ==================== */}
          {mode === 'forgot' && (
            <form onSubmit={handleRequestResetSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="admin-recovery-email"
                  className="text-xs text-[#172033] font-semibold block mb-1.5"
                >
                  {isAr
                    ? 'البريد الإلكتروني للمدير أو اسم المستخدم (AlAA)'
                    : 'Administrator Email or Username (AlAA)'}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3.5" />
                  <input
                    id="admin-recovery-email"
                    type="text"
                    required
                    value={recoveryIdentifier}
                    onChange={(e) => setRecoveryIdentifier(e.target.value)}
                    placeholder={`AlAA or ${designatedAdminEmail}`}
                    autoComplete="email"
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl pl-10 pr-3 rtl:pl-3 rtl:pr-10 py-2.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 transition-all"
                  />
                </div>
                <p className="text-[11px] text-[#64748B] mt-1.5 leading-relaxed">
                  {isAr
                    ? 'سنرسل رابط إعادة تعيين كلمة المرور مباشرة عبر خدمة Firebase Authentication.'
                    : 'Firebase Authentication will send a password reset link directly to your admin email inbox.'}
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-[#007AFF]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Mail className="w-4 h-4" />
                )}
                <span>
                  {loading
                    ? isAr
                      ? 'جاري الإرسال...'
                      : 'Sending Reset Email...'
                    : isAr
                    ? 'إرسال رابط إعادة التعيين'
                    : 'Send Firebase Reset Email'}
                </span>
              </button>

              <div className="pt-2 flex items-center justify-end text-xs">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-[#64748B] hover:text-[#172033] cursor-pointer"
                >
                  {isAr ? 'العودة لتسجيل الدخول' : 'Back to Sign In'}
                </button>
              </div>
            </form>
          )}

          {/* Secure Firebase Authentication Footer */}
          <div className="pt-4 border-t border-[#DCE5F0] flex items-center justify-center gap-1.5 text-[11px] text-[#64748B]">
            <Shield className="w-3.5 h-3.5 text-[#007AFF]" />
            <span>
              {isAr
                ? 'جلسة محمية ومصادق عليها عبر Firebase Authentication'
                : 'Protected by Firebase Authentication'}
            </span>
          </div>
        </div>
      </main>
    </div>
  );
};
