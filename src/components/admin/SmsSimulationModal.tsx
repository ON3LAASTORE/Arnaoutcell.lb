import React, { useEffect, useState } from 'react';
import {
  X,
  MessageSquare,
  Copy,
  Check,
  Send,
  Trash2,
  ArrowRight,
  Clock,
  CheckCircle2,
  FlaskConical,
} from 'lucide-react';
import type { OrderStatus, SimulatedSmsNotification } from '../../types';
import {
  buildDeliverySmsSimulation,
  calculateSmsMetrics,
} from '../../utils/smsNotificationHelpers';

export interface SmsSimulationModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: 'en' | 'ar';
  storeName: string;
  storeNameAr?: string;
  storePhone: string;
  activeSms: SimulatedSmsNotification | null;
  smsLog: SimulatedSmsNotification[];
  initialTab?: 'preview' | 'log' | 'sandbox';
  onRecordSandboxSms: (entry: SimulatedSmsNotification) => void;
  onClearLog: () => void;
}

const PENDING_OPTIONS: OrderStatus[] = [
  'new',
  'confirmed',
  'preparing',
  'ready_for_delivery',
  'out_for_delivery',
];

export const SmsSimulationModal: React.FC<SmsSimulationModalProps> = ({
  isOpen,
  onClose,
  lang,
  storeName,
  storeNameAr,
  storePhone,
  activeSms,
  smsLog,
  initialTab = 'preview',
  onRecordSandboxSms,
  onClearLog,
}) => {
  const isAr = lang === 'ar';
  const [tab, setTab] = useState<'preview' | 'log' | 'sandbox'>(initialTab);
  const [selectedSms, setSelectedSms] = useState<SimulatedSmsNotification | null>(
    activeSms || smsLog[0] || null
  );
  const [previewLang, setPreviewLang] = useState<'en' | 'ar'>(isAr ? 'ar' : 'en');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Interactive Sandbox state (does not mutate real orders ledger)
  const [sandboxOrderId, setSandboxOrderId] = useState('OAA-2027-TEST');
  const [sandboxName, setSandboxName] = useState('Rami Khoury');
  const [sandboxPhone, setSandboxPhone] = useState('70 773 067');
  const [sandboxArea, setSandboxArea] = useState('Chouf');
  const [sandboxTotal, setSandboxTotal] = useState('450');
  const [sandboxPrevStatus, setSandboxPrevStatus] = useState<OrderStatus>('out_for_delivery');

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    if (activeSms) {
      setSelectedSms(activeSms);
    } else if (smsLog.length > 0 && !selectedSms) {
      setSelectedSms(smsLog[0]);
    }
  }, [isOpen, initialTab, activeSms]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!copiedId) return;
    const t = window.setTimeout(() => setCopiedId(null), 1800);
    return () => window.clearTimeout(t);
  }, [copiedId]);

  if (!isOpen) return null;

  const copyMessage = async (text: string, token: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedId(token);
        return;
      }
    } catch {
      // Fallback
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedId(token);
    } catch {
      // Silent
    }
  };

  const handleRunSandbox = (e: React.FormEvent) => {
    e.preventDefault();
    const numericTotal = Math.max(0, Number(sandboxTotal) || 0);
    const simulated = buildDeliverySmsSimulation(
      {
        id: (sandboxOrderId.trim() || 'OAA-2027-TEST').toUpperCase(),
        customer: {
          fullName: sandboxName.trim() || 'Customer',
          phone: sandboxPhone.trim() || '70 773 067',
          cityArea: sandboxArea.trim() || 'Chouf',
          addressLine: '',
        },
        items: [
          {
            productId: 'sandbox-item',
            productName: 'Sample Item',
            brand: 'Store',
            price: numericTotal,
            quantity: 1,
            image: '',
          },
        ],
        total: numericTotal,
      },
      {
        previousStatus: sandboxPrevStatus,
        storeName,
        storeNameAr,
        storePhone,
      }
    );
    onRecordSandboxSms(simulated);
    setSelectedSms(simulated);
    setTab('preview');
  };

  const previewText = selectedSms
    ? previewLang === 'ar'
      ? selectedSms.messageAr
      : selectedSms.messageEn
    : '';
  const previewMetrics = calculateSmsMetrics(previewText);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sms-simulation-modal-title"
      data-testid="sms-preview-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white border border-[#DCE5F0] rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#DCE5F0] flex items-center justify-between gap-3 bg-[#F5F8FC]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EAF3FF] border border-[#BAE6FD] text-[#007AFF] flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="sms-simulation-modal-title"
                className="text-sm sm:text-base font-black text-[#172033] truncate"
              >
                {isAr
                  ? 'محاكاة إشعارات SMS للتسليم'
                  : 'Delivery SMS Notification Simulator'}
              </h2>
              <p className="text-[11px] text-[#64748B]">
                {isAr
                  ? 'محاكاة محلية — لا يتم إرسال رسائل فعلية أو خصم رصيد.'
                  : 'Local simulation — no carrier charges or external SMS gateway invoked.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق نافذة SMS' : 'Close SMS simulation modal'}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#172033] hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-[#DCE5F0] flex items-center gap-4 text-xs font-bold bg-white">
          <button
            type="button"
            onClick={() => setTab('preview')}
            className={`pb-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'preview'
                ? 'border-[#007AFF] text-[#007AFF]'
                : 'border-transparent text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {isAr ? 'معاينة الرسالة' : 'SMS Preview'}
          </button>
          <button
            type="button"
            data-testid="sms-log-tab-btn"
            onClick={() => setTab('log')}
            className={`pb-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              tab === 'log'
                ? 'border-[#007AFF] text-[#007AFF]'
                : 'border-transparent text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {isAr ? `السجل (${smsLog.length})` : `Dispatch Log (${smsLog.length})`}
          </button>
          <button
            type="button"
            data-testid="sms-sandbox-tab-btn"
            onClick={() => setTab('sandbox')}
            className={`pb-3 border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'sandbox'
                ? 'border-[#007AFF] text-[#007AFF]'
                : 'border-transparent text-[#64748B] hover:text-[#172033]'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>{isAr ? 'اختبار سريع' : 'Test Sandbox'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {tab === 'preview' && (
            selectedSms ? (
              <div className="space-y-4">
                {/* Metadata row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE5F0]">
                    <span className="block text-[10px] font-semibold text-[#64748B] uppercase">
                      {isAr ? 'رقم الطلب' : 'Order'}
                    </span>
                    <span dir="ltr" className="mt-0.5 block font-mono font-bold text-[#007AFF]">
                      {selectedSms.orderId}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE5F0]">
                    <span className="block text-[10px] font-semibold text-[#64748B] uppercase">
                      {isAr ? 'المستلم' : 'Recipient'}
                    </span>
                    <span
                      dir="ltr"
                      className="mt-0.5 block font-mono font-bold text-[#172033] tabular-nums"
                    >
                      {selectedSms.recipientPhone}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE5F0]">
                    <span className="block text-[10px] font-semibold text-[#64748B] uppercase">
                      {isAr ? 'التحويل' : 'Transition'}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 font-bold text-[#172033] text-[11px] capitalize">
                      <span className="truncate">{selectedSms.previousStatus.replace(/_/g, ' ')}</span>
                      <ArrowRight className="w-3 h-3 shrink-0 text-[#007AFF]" />
                      <span className="text-[#16A34A]">delivered</span>
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE5F0]">
                    <span className="block text-[10px] font-semibold text-[#64748B] uppercase">
                      {isAr ? 'الترميز' : 'Encoding'}
                    </span>
                    <span className="mt-0.5 block font-mono font-bold text-[#172033] tabular-nums">
                      {previewMetrics.encoding} · {previewMetrics.segmentCount} seg
                    </span>
                  </div>
                </div>

                {/* Language toggle inside SMS preview */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="SMS preview language"
                    className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F5F8FC] border border-[#DCE5F0]"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewLang('en')}
                      aria-pressed={previewLang === 'en'}
                      className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                        previewLang === 'en'
                          ? 'bg-[#007AFF] text-white'
                          : 'text-[#64748B] hover:text-[#172033]'
                      }`}
                    >
                      English (GSM-7)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewLang('ar')}
                      aria-pressed={previewLang === 'ar'}
                      className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                        previewLang === 'ar'
                          ? 'bg-[#007AFF] text-white'
                          : 'text-[#64748B] hover:text-[#172033]'
                      }`}
                    >
                      العربية (UCS-2)
                    </button>
                  </div>

                  <span className="text-[11px] text-[#64748B] tabular-nums font-mono">
                    {previewMetrics.charCount} chars · ID: {selectedSms.id}
                  </span>
                </div>

                {/* Simulated Handset SMS Screen */}
                <div className="rounded-3xl bg-[#0F172A] p-4 sm:p-5 text-white border border-slate-800 shadow-inner">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 pb-3 mb-4 border-b border-white/10">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-full bg-[#007AFF] text-white font-black text-xs flex items-center justify-center">
                        {(storeName || 'O').slice(0, 1)}
                      </span>
                      <div>
                        <div className="font-bold text-white leading-tight">{storeName}</div>
                        <div className="text-[10px] text-slate-400 font-mono" dir="ltr">
                          To: {selectedSms.recipientPhone}
                        </div>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Simulated Delivered</span>
                    </span>
                  </div>

                  <div
                    dir={previewLang === 'ar' ? 'rtl' : 'ltr'}
                    data-testid="sms-preview-bubble"
                    className={`max-w-[90%] rounded-2xl bg-[#1E293B] border border-white/10 px-4 py-3.5 text-sm leading-relaxed text-slate-100 ${
                      previewLang === 'ar' ? 'ms-auto rounded-tr-sm' : 'rounded-tl-sm'
                    }`}
                  >
                    {previewText}
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {new Date(selectedSms.sentAtIso).toLocaleString()}
                    </span>
                    <span>Simulated SMS · {selectedSms.deliveryStatus.replace(/_/g, ' ')}</span>
                  </div>
                </div>

                {/* Copy action */}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => copyMessage(previewText, `sms-${selectedSms.id}-${previewLang}`)}
                    className="px-4 py-2 rounded-xl bg-[#F5F8FC] hover:bg-[#EAF3FF] border border-[#DCE5F0] text-[#172033] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedId === `sms-${selectedSms.id}-${previewLang}` ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                        <span>{isAr ? 'تم النسخ' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#007AFF]" />
                        <span>{isAr ? 'نسخ نص الرسالة' : 'Copy SMS Text'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center space-y-3">
                <MessageSquare className="w-9 h-9 text-[#94A3B8] mx-auto" />
                <p className="text-sm font-bold text-[#172033]">
                  {isAr ? 'لا توجد رسائل SMS محاكاة بعد' : 'No simulated SMS messages yet'}
                </p>
                <p className="text-xs text-[#64748B] max-w-sm mx-auto">
                  {isAr
                    ? 'حدّث حالة أي طلب قيد الانتظار إلى "DELIVERED" أو جرّب أداة الاختبار السريع لمعاينة إشعار التسليم.'
                    : 'Update any pending order status to DELIVERED, or open Test Sandbox to preview the exact delivery SMS notification.'}
                </p>
                <button
                  type="button"
                  onClick={() => setTab('sandbox')}
                  className="px-4 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>{isAr ? 'افتح الاختبار السريع' : 'Open Test Sandbox'}</span>
                </button>
              </div>
            )
          )}

          {tab === 'log' && (
            <div className="space-y-3">
              {smsLog.length > 0 && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#64748B] font-medium tabular-nums">
                    {isAr
                      ? `${smsLog.length} رسالة محاكاة محفوظة محلياً`
                      : `${smsLog.length} simulated SMS notification(s) saved locally`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearLog();
                      setSelectedSms(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#DC2626] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isAr ? 'مسح السجل' : 'Clear Log'}</span>
                  </button>
                </div>
              )}

              {smsLog.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#64748B]">
                  {isAr ? 'السجل فارغ حالياً.' : 'The SMS simulation log is currently empty.'}
                </p>
              ) : (
                <div className="divide-y divide-[#DCE5F0] border border-[#DCE5F0] rounded-2xl overflow-hidden bg-white">
                  {smsLog.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        setSelectedSms(entry);
                        setTab('preview');
                      }}
                      className="w-full text-left rtl:text-right p-4 hover:bg-[#F5F8FC] transition-colors cursor-pointer flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-[#007AFF]">{entry.orderId}</span>
                          <span dir="ltr" className="font-mono text-[#172033] tabular-nums">
                            {entry.recipientPhone}
                          </span>
                          <span className="text-[11px] font-semibold text-[#16A34A]">
                            {entry.previousStatus.replace(/_/g, ' ')} → delivered
                          </span>
                        </div>
                        <p className="text-xs text-[#64748B] truncate max-w-md">
                          {isAr ? entry.messageAr : entry.messageEn}
                        </p>
                      </div>
                      <span className="text-[10px] text-[#64748B] whitespace-nowrap shrink-0 tabular-nums">
                        {new Date(entry.sentAtIso).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'sandbox' && (
            <form onSubmit={handleRunSandbox} className="space-y-4 text-xs">
              <p className="text-[#64748B] leading-relaxed">
                {isAr
                  ? 'أنشئ محاكاة لإشعار التسليم دون تعديل الطلبات الحقيقية في المتجر.'
                  : 'Trigger a simulated pending → delivered SMS notification without creating or modifying real store orders.'}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="font-bold text-[#172033]">
                    {isAr ? 'رقم الطلب' : 'Order ID'}
                  </span>
                  <input
                    type="text"
                    value={sandboxOrderId}
                    onChange={(e) => setSandboxOrderId(e.target.value)}
                    dir="ltr"
                    className="w-full rounded-xl border border-[#DCE5F0] px-3 py-2 font-mono text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-bold text-[#172033]">
                    {isAr ? 'الحالة السابقة' : 'Previous Pending Status'}
                  </span>
                  <select
                    value={sandboxPrevStatus}
                    onChange={(e) => setSandboxPrevStatus(e.target.value as OrderStatus)}
                    className="w-full rounded-xl border border-[#DCE5F0] px-3 py-2 text-[#172033] focus:outline-none focus:border-[#007AFF] bg-white"
                  >
                    {PENDING_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st.replace(/_/g, ' ').toUpperCase()}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="font-bold text-[#172033]">
                    {isAr ? 'اسم العميل' : 'Customer Name'}
                  </span>
                  <input
                    type="text"
                    value={sandboxName}
                    onChange={(e) => setSandboxName(e.target.value)}
                    className="w-full rounded-xl border border-[#DCE5F0] px-3 py-2 text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-bold text-[#172033]">
                    {isAr ? 'رقم الهاتف' : 'Phone Number'}
                  </span>
                  <input
                    type="text"
                    value={sandboxPhone}
                    onChange={(e) => setSandboxPhone(e.target.value)}
                    dir="ltr"
                    className="w-full rounded-xl border border-[#DCE5F0] px-3 py-2 font-mono text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-bold text-[#172033]">
                    {isAr ? 'المنطقة' : 'Delivery Area'}
                  </span>
                  <input
                    type="text"
                    value={sandboxArea}
                    onChange={(e) => setSandboxArea(e.target.value)}
                    className="w-full rounded-xl border border-[#DCE5F0] px-3 py-2 text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-bold text-[#172033]">
                    {isAr ? 'الإجمالي (USD)' : 'Order Total (USD)'}
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={sandboxTotal}
                    onChange={(e) => setSandboxTotal(e.target.value)}
                    dir="ltr"
                    className="w-full rounded-xl border border-[#DCE5F0] px-3 py-2 font-mono text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </label>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  data-testid="sms-sandbox-send-btn"
                  className="px-5 py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {isAr ? 'محاكاة إرسال SMS الآن' : 'Simulate Delivery SMS'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
