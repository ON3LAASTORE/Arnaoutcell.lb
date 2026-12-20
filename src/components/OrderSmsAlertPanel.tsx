import React, { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Phone,
  Send,
  AlertTriangle,
  BellOff,
  Clock,
} from 'lucide-react';
import { Language, Order } from '../types';
import { maskPhoneNumberForDisplay } from '../utils/smsNotificationHelpers';
import {
  normalizePhoneToE164,
  TwilioConfigSummary,
  TwilioSmsDispatchRecord,
} from '../utils/twilioSmsHelpers';
import {
  fetchOrderSmsPublicState,
  PublicSmsSubscription,
  subscribeToOrderStatusSms,
  triggerOrderStatusSmsNow,
  unsubscribeFromOrderStatusSms,
} from '../services/twilioSmsService';

export interface OrderSmsAlertPanelProps {
  order: Order;
  lang: Language;
}

export const OrderSmsAlertPanel: React.FC<OrderSmsAlertPanelProps> = ({
  order,
  lang,
}) => {
  const isAr = lang === 'ar';

  const [phoneInput, setPhoneInput] = useState(order.customer?.phone || '');
  const [twilioConfig, setTwilioConfig] = useState<TwilioConfigSummary>({
    configured: false,
    mode: 'preview',
    fromNumberMasked: null,
  });
  const [subscriptions, setSubscriptions] = useState<PublicSmsSubscription[]>([]);
  const [logs, setLogs] = useState<TwilioSmsDispatchRecord[]>([]);
  const [isLoadingState, setIsLoadingState] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTriggering, setIsTriggering] = useState(false);
  const [isUnsubscribing, setIsUnsubscribing] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const loadState = useCallback(async () => {
    setIsLoadingState(true);
    try {
      const state = await fetchOrderSmsPublicState(order.id);
      if (state.success) {
        setTwilioConfig(state.twilio);
        setSubscriptions(state.subscriptions || []);
        setLogs(state.logs || []);
      }
    } catch {
      // Keep default preview state silently if offline
    } finally {
      setIsLoadingState(false);
    }
  }, [order.id]);

  useEffect(() => {
    setPhoneInput(order.customer?.phone || '');
    setFeedback(null);
    void loadState();
  }, [order.id, order.customer?.phone, loadState]);

  const activeSub = subscriptions.find((s) => s.active) || null;
  const liveE164 = phoneInput.trim() ? normalizePhoneToE164(phoneInput) : null;
  const maskedOrderPhone = order.customer?.phone
    ? maskPhoneNumberForDisplay(order.customer.phone)
    : '';

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!normalizePhoneToE164(phoneInput)) {
      setFeedback({
        type: 'error',
        text: isAr
          ? 'يرجى إدخال رقم هاتف لبناني أو دولي صالح (مثال: 70 773 067).'
          : 'Please enter a valid Lebanese or international mobile number (e.g. 70 773 067).',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await subscribeToOrderStatusSms({
        orderId: order.id,
        phone: phoneInput.trim(),
        currentStatus: order.status,
        lang,
      });

      if (!res.success) {
        setFeedback({
          type: 'error',
          text:
            res.error ||
            (isAr
              ? 'تعذر تفعيل تنبيهات SMS حالياً.'
              : 'Could not activate Twilio SMS alerts right now.'),
        });
        return;
      }

      if (res.twilio) setTwilioConfig(res.twilio);
      if (res.subscription) {
        setSubscriptions((prev) => {
          const filtered = prev.filter((item) => item.id !== res.subscription!.id);
          return [res.subscription!, ...filtered];
        });
      }
      if (res.dispatch) {
        setLogs((prev) => [res.dispatch!, ...prev].slice(0, 10));
      }

      if (res.dispatch?.dispatchStatus === 'failed') {
        setFeedback({
          type: 'warning',
          text: isAr
            ? `تم حفظ اشتراكك، لكن تعذر إرسال SMS عبر Twilio: ${res.dispatch.errorMessage || ''}`
            : `Subscription saved, though Twilio could not deliver the initial SMS: ${res.dispatch.errorMessage || 'check credentials'}.`,
        });
      } else if (res.twilio?.mode === 'live') {
        setFeedback({
          type: 'success',
          text: isAr
            ? 'تم تفعيل تنبيهات Twilio SMS وإرسال تحديث حالة الطلب الآن.'
            : 'Twilio SMS alerts enabled and current status SMS queued for delivery.',
        });
      } else {
        setFeedback({
          type: 'success',
          text: isAr
            ? 'تم تفعيل تنبيهات SMS وحفظ معاينة الرسالة (وضع التجربة — أضف مفاتيح Twilio للإرسال الفعلي).'
            : 'SMS alerts activated and preview logged (Preview mode — configure Twilio keys in server secrets for live carrier SMS).',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendStatusNow = async () => {
    setFeedback(null);
    setIsTriggering(true);
    try {
      const res = await triggerOrderStatusSmsNow({
        orderId: order.id,
        status: order.status,
        lang,
        ...(activeSub ? {} : phoneInput.trim() ? { phone: phoneInput.trim() } : {}),
      });

      if (!res.success) {
        setFeedback({
          type: res.cooldownActive ? 'warning' : 'error',
          text:
            res.error ||
            (isAr
              ? 'تعذر إرسال تحديث SMS حالياً.'
              : 'Could not trigger status SMS right now.'),
        });
        return;
      }

      if (res.twilio) setTwilioConfig(res.twilio);
      if (res.dispatched && res.dispatched.length > 0) {
        setLogs((prev) => [...res.dispatched!, ...prev].slice(0, 10));
        const first = res.dispatched[0];
        if (first.dispatchStatus === 'failed') {
          setFeedback({
            type: 'warning',
            text: first.errorMessage || (isAr ? 'فشل إرسال Twilio SMS.' : 'Twilio SMS failed to send.'),
          });
        } else if (res.twilio?.mode === 'live') {
          setFeedback({
            type: 'success',
            text: isAr
              ? 'تم إرسال تحديث الحالة عبر Twilio SMS بنجاح.'
              : 'Order status SMS triggered via Twilio successfully.',
          });
        } else {
          setFeedback({
            type: 'success',
            text: isAr
              ? 'تم تسجيل معاينة رسالة SMS لحالة الطلب الحالية.'
              : 'Order status SMS preview generated and logged via Twilio server route.',
          });
        }
      }
    } finally {
      setIsTriggering(false);
    }
  };

  const handleUnsubscribe = async () => {
    if (!activeSub) return;
    setFeedback(null);
    setIsUnsubscribing(true);
    try {
      const res = await unsubscribeFromOrderStatusSms({
        orderId: order.id,
        subscriptionId: activeSub.id,
      });
      if (res.success) {
        setSubscriptions((prev) => prev.filter((s) => s.id !== activeSub.id));
        setFeedback({
          type: 'success',
          text: isAr
            ? 'تم إيقاف تنبيهات SMS لهذا الطلب.'
            : 'Automated SMS updates turned off for this order.',
        });
      }
    } finally {
      setIsUnsubscribing(false);
    }
  };

  return (
    <div
      data-testid="track-order-twilio-panel"
      className="p-5 sm:p-6 rounded-2xl bg-[#F5F8FC] dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#EAF3FF] dark:bg-[#172540] border border-[#BAE6FD] dark:border-[#1E3A5F] text-[#007AFF] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h4 className="text-sm font-black text-[#172033] dark:text-[#F8FAFC]">
              {isAr ? 'تنبيهات SMS التلقائية (Twilio)' : 'Automated SMS Updates (Twilio)'}
            </h4>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              {isAr
                ? 'استلم رسالة SMS فورية عبر Twilio عند كل تحديث لحالة هذا الطلب.'
                : 'Receive an automated Twilio SMS whenever this order status updates.'}
            </p>
          </div>
        </div>

        <span
          data-testid="twilio-mode-badge"
          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border shrink-0 ${
            twilioConfig.mode === 'live'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-[#16A34A] dark:text-emerald-400'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300'
          }`}
        >
          {twilioConfig.mode === 'live'
            ? isAr
              ? 'Twilio مباشر'
              : 'Twilio Live'
            : isAr
            ? 'وضع المعاينة'
            : 'Twilio Preview Mode'}
        </span>
      </div>

      {/* Active subscription summary OR subscribe form */}
      {isLoadingState ? (
        <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-slate-400 py-1">
          <Loader2 className="w-4 h-4 animate-spin text-[#007AFF]" />
          <span>{isAr ? 'جاري التحقق من حالة التنبيهات...' : 'Loading SMS alert status...'}</span>
        </div>
      ) : activeSub ? (
        <div
          data-testid="twilio-active-subscription"
          className="p-4 rounded-xl bg-white dark:bg-[#111A2E] border border-emerald-200 dark:border-emerald-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-[#16A34A] dark:text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">
                {isAr ? 'تنبيهات SMS مفعّلة لهذا الطلب' : 'Automated SMS alerts active'}
              </p>
              <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 tabular-nums">
                <span dir="ltr">{activeSub.phoneMasked}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 shrink-0">
            <button
              type="button"
              disabled={isTriggering}
              onClick={handleSendStatusNow}
              data-testid="twilio-send-now-btn"
              className="h-10 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isTriggering ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{isAr ? 'إرسال تحديث الحالة الآن' : 'Send Status SMS Now'}</span>
            </button>
            <button
              type="button"
              disabled={isUnsubscribing}
              onClick={handleUnsubscribe}
              data-testid="twilio-unsubscribe-btn"
              className="h-10 px-3.5 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-transparent hover:border-rose-400 text-[#475569] dark:text-slate-300 hover:text-[#DC2626] dark:hover:text-rose-400 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <BellOff className="w-3.5 h-3.5" />
              <span>{isAr ? 'إيقاف' : 'Turn Off'}</span>
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubscribe} noValidate className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Phone className="w-4 h-4 text-[#64748B] absolute left-3.5 rtl:left-auto rtl:right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="tel"
                inputMode="tel"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  if (feedback?.type === 'error') setFeedback(null);
                }}
                dir="ltr"
                data-testid="twilio-phone-input"
                aria-label={isAr ? 'رقم الهاتف لاستلام تنبيهات SMS' : 'Mobile number for Twilio SMS alerts'}
                placeholder={maskedOrderPhone ? `+961 70 773 067` : '+961 70 773 067'}
                className="w-full h-11 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] pl-10 pr-3.5 rtl:pl-3.5 rtl:pr-10 text-xs sm:text-sm font-mono tabular-nums text-[#172033] dark:text-[#F8FAFC] placeholder-[#94A3B8] focus:outline-none focus:border-[#007AFF]"
              />
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              data-testid="twilio-subscribe-btn"
              className="h-11 px-5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <BellRing className="w-4 h-4" />
              )}
              <span>{isAr ? 'تفعيل تنبيه SMS' : 'Enable SMS Alerts'}</span>
            </button>
          </div>
          {liveE164 && (
            <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400">
              {isAr ? 'صيغة الإرسال (E.164): ' : 'Twilio recipient format: '}
              <span dir="ltr" className="text-[#172033] dark:text-slate-200 font-semibold">
                {liveE164}
              </span>
            </p>
          )}
        </form>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          data-testid="twilio-feedback-banner"
          className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300'
              : feedback.type === 'warning'
              ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
              : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Recent Dispatched / Previewed SMS History for this Order */}
      {logs.length > 0 && (
        <div
          data-testid="twilio-dispatch-logs"
          className="pt-3 border-t border-[#DCE5F0] dark:border-[#1E293B] space-y-2.5"
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
            {isAr ? 'سجل رسائل SMS لهذا الطلب' : 'SMS Dispatch Log'}
          </p>
          <div className="space-y-2">
            {logs.slice(0, 3).map((entry) => (
              <div
                key={entry.id}
                className="p-3.5 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 font-semibold text-[#172033] dark:text-[#F8FAFC]">
                    <MessageSquare className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8] shrink-0" />
                    <span className="capitalize">{entry.status.replace(/_/g, ' ')}</span>
                    <span
                      dir="ltr"
                      className="font-mono text-[#64748B] dark:text-slate-400"
                    >
                      {entry.recipientPhoneMasked}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[#64748B] dark:text-slate-400">
                    <span
                      className={`font-bold ${
                        entry.dispatchStatus === 'failed'
                          ? 'text-[#DC2626] dark:text-rose-400'
                          : entry.deliveryMode === 'twilio_live'
                          ? 'text-[#16A34A] dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {entry.dispatchStatus === 'failed'
                        ? isAr
                          ? 'فشل الإرسال'
                          : 'Failed'
                        : entry.deliveryMode === 'twilio_live'
                        ? entry.dispatchStatus === 'sent'
                          ? isAr
                            ? 'تم الإرسال'
                            : 'Sent via Twilio'
                          : isAr
                          ? 'في الطابور'
                          : 'Queued (Twilio)'
                        : isAr
                        ? 'معاينة SMS'
                        : 'Preview Logged'}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {new Date(entry.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
                <p
                  dir={entry.lang === 'ar' ? 'rtl' : 'ltr'}
                  className="text-xs text-[#334155] dark:text-slate-200 leading-relaxed"
                >
                  {entry.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default OrderSmsAlertPanel;
