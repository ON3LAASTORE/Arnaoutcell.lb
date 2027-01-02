import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Heart,
  ShoppingBag,
  TicketPercent,
  Trash2,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { ToastMessage } from '../utils/toastHelpers';

interface ToastCardProps {
  toast: ToastMessage;
  isArabic: boolean;
  onDismiss: (id: string) => void;
  onAction: (toast: ToastMessage) => void;
}

const ToastCard: React.FC<ToastCardProps> = ({ toast, isArabic, onDismiss, onAction }) => {
  const [isPaused, setIsPaused] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const remainingRef = useRef(toast.durationMs);
  const startRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    remainingRef.current = toast.durationMs;
    setThumbFailed(false);
  }, [toast.id, toast.durationMs]);

  useEffect(() => {
    if (isPaused) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (startRef.current !== null) {
        const elapsed = Date.now() - startRef.current;
        remainingRef.current = Math.max(250, remainingRef.current - elapsed);
        startRef.current = null;
      }
      return;
    }

    startRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      onDismiss(toast.id);
    }, remainingRef.current);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPaused, toast.id, onDismiss]);

  const accentBarClass =
    toast.kind === 'wishlist' && toast.tone !== 'neutral'
      ? 'bg-rose-500'
      : toast.kind === 'coupon' && toast.tone !== 'neutral'
        ? 'bg-emerald-500'
        : toast.tone === 'neutral'
          ? 'bg-slate-400 dark:bg-slate-500'
          : 'bg-[#00BAF2]';

  const iconContainerClass =
    toast.kind === 'wishlist' && toast.tone !== 'neutral'
      ? 'bg-rose-500/12 text-rose-500 dark:bg-rose-500/20 dark:text-rose-400'
      : toast.kind === 'coupon' && toast.tone !== 'neutral'
        ? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400'
        : toast.tone === 'neutral'
          ? 'bg-slate-100 text-slate-500 dark:bg-white/[0.08] dark:text-slate-300'
          : 'bg-[#00BAF2]/12 text-[#0284C7] dark:bg-[#00BAF2]/20 dark:text-[#38BDF8]';

  const actionButtonClass =
    toast.kind === 'wishlist'
      ? 'text-rose-600 hover:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/15'
      : 'text-[#0284C7] hover:bg-[#00BAF2]/10 dark:text-[#38BDF8] dark:hover:bg-[#00BAF2]/15';

  const renderIcon = () => {
    if (toast.tone === 'neutral') {
      return toast.kind === 'wishlist' ? (
        <Heart className="w-4 h-4" />
      ) : toast.kind === 'coupon' ? (
        <TicketPercent className="w-4 h-4" />
      ) : (
        <Trash2 className="w-4 h-4" />
      );
    }

    if (toast.kind === 'wishlist') {
      return <Heart className="w-4 h-4 fill-current" />;
    }
    if (toast.kind === 'coupon') {
      return <TicketPercent className="w-4 h-4" />;
    }
    if (toast.tone === 'success') {
      return <CheckCircle2 className="w-4 h-4" />;
    }
    return <ShoppingBag className="w-4 h-4" />;
  };

  return (
    <motion.div
      layout
      role="status"
      data-testid="toast-item"
      data-toast-kind={toast.kind}
      data-toast-tone={toast.tone}
      initial={{ opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.95, transition: { duration: 0.16 } }}
      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.75 }}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      dir={isArabic ? 'rtl' : 'ltr'}
      className="pointer-events-auto relative overflow-hidden rounded-2xl bg-white/95 dark:bg-[#0E1626]/95 backdrop-blur-xl border border-slate-200/90 dark:border-white/[0.12] shadow-[0_14px_40px_rgba(15,23,42,0.16)] dark:shadow-[0_18px_46px_rgba(0,0,0,0.52)]"
    >
      <div className="flex items-center gap-3 px-3.5 py-3">
        {toast.thumbnailUrl && !thumbFailed ? (
          <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-slate-100 dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] shrink-0">
            <img
              src={toast.thumbnailUrl}
              alt=""
              loading="lazy"
              onError={() => setThumbFailed(true)}
              className="w-full h-full object-cover"
            />
            <span
              className={`absolute bottom-0.5 end-0.5 w-4 h-4 rounded-full flex items-center justify-center shadow-xs ${
                toast.kind === 'wishlist' && toast.tone !== 'neutral'
                  ? 'bg-rose-500 text-white'
                  : toast.tone === 'neutral'
                    ? 'bg-slate-600 text-white'
                    : 'bg-[#00BAF2] text-white'
              }`}
            >
              {toast.kind === 'wishlist' ? (
                <Heart className={`w-2.5 h-2.5 ${toast.tone !== 'neutral' ? 'fill-current' : ''}`} />
              ) : toast.tone === 'neutral' ? (
                <Trash2 className="w-2.5 h-2.5" />
              ) : (
                <CheckCircle2 className="w-2.5 h-2.5" />
              )}
            </span>
          </div>
        ) : (
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconContainerClass}`}
          >
            {renderIcon()}
          </div>
        )}

        <div className="min-w-0 flex-1 text-start">
          <p className="text-[13px] font-semibold leading-snug text-slate-900 dark:text-white truncate">
            {toast.title}
          </p>
          {toast.description && (
            <p className="text-[11.5px] leading-snug text-slate-600 dark:text-slate-300/90 truncate mt-0.5">
              {toast.description}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {toast.action && (
            <button
              type="button"
              onClick={() => onAction(toast)}
              className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00BAF2] ${actionButtonClass}`}
            >
              {toast.action.label}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label={isArabic ? 'إغلاق الإشعار' : 'Dismiss notification'}
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00BAF2]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Auto-dismiss progress hairline */}
      <div className="h-[2.5px] w-full bg-slate-100 dark:bg-white/[0.06]">
        <motion.div
          key={`${toast.id}-${isPaused ? 'p' : 'r'}`}
          initial={{ scaleX: Math.max(0, Math.min(1, remainingRef.current / Math.max(1, toast.durationMs))) }}
          animate={isPaused ? undefined : { scaleX: 0 }}
          transition={{ duration: Math.max(0.2, remainingRef.current / 1000), ease: 'linear' }}
          style={{ transformOrigin: isArabic ? 'right' : 'left' }}
          className={`h-full w-full ${accentBarClass}`}
        />
      </div>
    </motion.div>
  );
};

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast, lang, setCurrentView, setIsCartOpen } = useShop();
  const isArabic = lang === 'ar';

  const handleAction = (toast: ToastMessage) => {
    if (toast.action?.target === 'wishlist') {
      setCurrentView('wishlist');
    } else if (toast.action?.target === 'cart') {
      setIsCartOpen(true);
    }
    dismissToast(toast.id);
  };

  return (
    <div
      role="region"
      aria-live="polite"
      aria-atomic="false"
      aria-label={isArabic ? 'الإشعارات' : 'Notifications'}
      data-testid="toast-container"
      className="pointer-events-none fixed z-[70] top-[calc(env(safe-area-inset-top,0px)+1rem)] inset-x-4 md:top-auto md:inset-x-auto md:bottom-6 md:left-6 md:rtl:left-auto md:rtl:right-6 flex flex-col gap-2.5 md:w-[360px] md:max-w-[calc(100vw-3rem)]"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {toasts.map((toast) => (
          <ToastCard
            key={toast.id}
            toast={toast}
            isArabic={isArabic}
            onDismiss={dismissToast}
            onAction={handleAction}
          />
        ))}
      </AnimatePresence>
    </div>
  );
};
