import React, { useState, useEffect } from 'react';
import { useShop } from '../../context/ShopContext';
import { useAdmin } from '../../context/AdminContext';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { auth, db } from '../../firebase';
import {
  getOrders,
  saveOrders,
  updateOrderStatus,
  getSimulatedSmsLog,
  recordSimulatedSms,
  clearSimulatedSmsLog,
} from '../../services/storageService';
import {
  isFirestoreInQuotaCooldown,
  isFirestoreQuotaExceededError,
  markFirestoreQuotaExceeded,
} from '../../utils/firestoreQuotaHelpers';
import { Order, OrderStatus, SimulatedSmsNotification } from '../../types';
import { downloadSalesOrdersCsvReport } from '../../services/csvReportService';
import { SmsSimulationModal } from './SmsSimulationModal';
import { Search, Printer, X, Download, AlertCircle, MessageSquare } from 'lucide-react';

const ALL_STATUSES: OrderStatus[] = [
  'new',
  'confirmed',
  'preparing',
  'ready_for_delivery',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'returned',
];

export const AdminOrders: React.FC = () => {
  const { lang, refreshData, storeSettings } = useShop();
  const { requirePermission } = useAdmin();
  const [orders, setOrders] = useState<Order[]>(() => getOrders());
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedOrderForInvoice, setSelectedOrderForInvoice] = useState<Order | null>(null);
  const [statusUpdateMsg, setStatusUpdateMsg] = useState('');
  const [orderUpdateError, setOrderUpdateError] = useState('');
  const [smsLog, setSmsLog] = useState<SimulatedSmsNotification[]>(() => getSimulatedSmsLog());
  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false);
  const [smsModalTab, setSmsModalTab] = useState<'preview' | 'log' | 'sandbox'>('preview');
  const [activeSmsPreview, setActiveSmsPreview] = useState<SimulatedSmsNotification | null>(null);
  const [lastTriggeredSms, setLastTriggeredSms] = useState<SimulatedSmsNotification | null>(null);

  useEffect(() => {
    if (!selectedOrderForInvoice) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedOrderForInvoice(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrderForInvoice]);

  // Real-time Firestore orders listener (gated on Firebase Auth + quota guard)
  useEffect(() => {
    if (typeof window === 'undefined' || isFirestoreInQuotaCooldown()) return;

    let unsubscribeOrders: (() => void) | null = null;
    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (unsubscribeOrders) {
        unsubscribeOrders();
        unsubscribeOrders = null;
      }
      if (!firebaseUser || isFirestoreInQuotaCooldown()) return;

      const ordersQuery = query(collection(db, 'orders'), limit(100));
      unsubscribeOrders = onSnapshot(
        ordersQuery,
        (snapshot) => {
          const remoteById = new Map<string, Order>();
          snapshot.docs.forEach((docSnap) => {
            const raw = docSnap.data() as Record<string, unknown>;
            const rawDate = raw.orderDate ?? raw.createdAt;
            const normalizedDate =
              typeof rawDate === 'string'
                ? rawDate
                : rawDate && typeof (rawDate as { toDate?: () => Date }).toDate === 'function'
                ? (rawDate as { toDate: () => Date }).toDate().toISOString()
                : new Date(0).toISOString();

            const orderId = typeof raw.id === 'string' && raw.id.trim() ? raw.id : docSnap.id;
            remoteById.set(orderId, {
              ...(raw as unknown as Order),
              id: orderId,
              orderDate: normalizedDate,
              items: Array.isArray(raw.items) ? (raw.items as Order['items']) : [],
              statusHistory: Array.isArray(raw.statusHistory)
                ? (raw.statusHistory as Order['statusHistory'])
                : [],
            });
          });

          const localOrders = getOrders();
          const mergedMap = new Map<string, Order>();
          localOrders.forEach((ord) => {
            if (ord?.id) mergedMap.set(ord.id, ord);
          });
          remoteById.forEach((ord, id) => {
            mergedMap.set(id, ord);
          });

          const merged = Array.from(mergedMap.values()).sort((a, b) => {
            const ta = Date.parse(a.orderDate || '') || 0;
            const tb = Date.parse(b.orderDate || '') || 0;
            return tb - ta;
          });

          saveOrders(merged);
          setOrders(merged);
          setOrderUpdateError('');
        },
        (err: { code?: string; message?: string }) => {
          if (isFirestoreQuotaExceededError(err)) {
            markFirestoreQuotaExceeded();
            return;
          }
          if (err?.code === 'permission-denied') {
            setOrderUpdateError(
              lang === 'ar'
                ? 'تم رفض الوصول لقراءة الطلبات من Firestore. تأكد من تسجيل الدخول بحساب المشرف.'
                : 'Permission denied reading live orders. Make sure you are signed in with your authorized admin Gmail.'
            );
          } else {
            console.warn('Firestore orders listener error:', err);
          }
        }
      );
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeOrders) {
        unsubscribeOrders();
      }
    };
  }, [lang]);

  const reloadOrders = () => {
    setOrders(getOrders());
    refreshData();
  };

  const handleStatusChange = (orderId: string, newStatus: OrderStatus) => {
    if (
      !requirePermission('manage_orders', {
        actionEn: `Update order ${orderId} status to ${newStatus}`,
        actionAr: `تحديث حالة الطلب ${orderId}`,
        requiredRoles: ['super_admin', 'order_manager'],
      })
    ) {
      return;
    }
    setOrderUpdateError('');
    const previousOrder = orders.find((o) => o.id === orderId);
    const prevLatestSmsId = previousOrder?.smsNotifications?.[0]?.id || null;
    const updated = updateOrderStatus(orderId, newStatus);
    if (updated) {
      reloadOrders();
      const nextLatestSms = updated.smsNotifications?.[0] || null;
      if (nextLatestSms && nextLatestSms.id !== prevLatestSmsId) {
        setSmsLog(getSimulatedSmsLog());
        setLastTriggeredSms(nextLatestSms);
        setStatusUpdateMsg(
          lang === 'ar'
            ? `تم تحديث الطلب ${orderId} إلى DELIVERED ومحاكاة إرسال SMS إلى ${nextLatestSms.recipientPhone}.`
            : `Order ${orderId} updated to delivered. Simulated SMS sent to ${nextLatestSms.recipientPhone}.`
        );
      } else {
        setLastTriggeredSms(null);
        setStatusUpdateMsg(`Order ${orderId} updated to ${newStatus}. Inventory synced.`);
        setTimeout(() => setStatusUpdateMsg(''), 4000);
      }
    } else {
      setOrderUpdateError(
        lang === 'ar'
          ? `تعذر تحديث حالة الطلب ${orderId}. يرجى تحديث الصفحة والمحاولة مرة أخرى.`
          : `Failed to update status for order ${orderId}. Please refresh and try again.`
      );
    }
  };

  const openSmsPreview = (
    sms: SimulatedSmsNotification | null,
    tab: 'preview' | 'log' | 'sandbox' = 'preview'
  ) => {
    setActiveSmsPreview(sms);
    setSmsModalTab(tab);
    setIsSmsModalOpen(true);
  };

  const q = search.toLowerCase();
  const filteredOrders = (orders || []).filter((o) => {
    const matchStatus = statusFilter === 'all' || o.status === statusFilter;
    const matchSearch =
      (o.id || '').toLowerCase().includes(q) ||
      (o.customer?.fullName || '').toLowerCase().includes(q) ||
      (o.customer?.phone || '').includes(search);
    return matchStatus && matchSearch;
  });

  const handleExportSalesCsv = () => {
    const scope = statusFilter === 'all' && !search.trim() ? 'All Orders' : 'Filtered Orders';
    const filename = downloadSalesOrdersCsvReport(filteredOrders, scope);
    setStatusUpdateMsg(
      lang === 'ar'
        ? `تم تصدير تقرير المبيعات (${filteredOrders.length} طلب) إلى ${filename}.`
        : `Exported sales CSV (${filteredOrders.length} order row(s)) to ${filename}.`
    );
    setTimeout(() => setStatusUpdateMsg(''), 5000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#DCE5F0]">
        <div>
          <h1 className="text-2xl font-black text-[#172033]">
            {lang === 'ar' ? 'إدارة الطلبات والشحن' : 'Customer Orders & Fulfillment'}
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            {lang === 'ar'
              ? 'تحديث حالات الطلبات، طباعة الفواتير، ومزامنة حركة المخزون التلقائية.'
              : 'Update order progress, print tax invoices, and maintain automatic inventory adjustments.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <span className="text-xs font-bold text-[#007AFF] bg-[#EAF3FF] px-3 py-1.5 rounded-xl border border-[#BAE6FD]">
            {filteredOrders.length} {lang === 'ar' ? 'طلبات مطابقة' : 'Orders'}
          </span>
          <button
            type="button"
            data-testid="admin-sms-log-btn"
            onClick={() => openSmsPreview(smsLog[0] || null, smsLog.length > 0 ? 'log' : 'sandbox')}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F5F8FC] border border-[#DCE5F0] text-[#172033] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#007AFF]" />
            <span>
              {lang === 'ar' ? `سجل SMS (${smsLog.length})` : `SMS Sim (${smsLog.length})`}
            </span>
          </button>
          <button
            type="button"
            data-testid="orders-export-csv"
            onClick={handleExportSalesCsv}
            className="px-3.5 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm shadow-[#007AFF]/20 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'تصدير المبيعات CSV' : 'Export Sales CSV'}</span>
          </button>
        </div>
      </div>

      {statusUpdateMsg && (
        <div
          data-testid={lastTriggeredSms ? 'sms-simulation-toast' : 'order-status-toast'}
          className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#16A34A] text-xs font-semibold flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            {lastTriggeredSms && <MessageSquare className="w-4 h-4 shrink-0" />}
            <span>{statusUpdateMsg}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {lastTriggeredSms && (
              <button
                type="button"
                data-testid="sms-toast-preview-btn"
                onClick={() => openSmsPreview(lastTriggeredSms, 'preview')}
                className="px-3 py-1 rounded-lg bg-[#16A34A] hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                {lang === 'ar' ? 'معاينة SMS' : 'Preview SMS'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setStatusUpdateMsg('');
                setLastTriggeredSms(null);
              }}
              aria-label="Dismiss status message"
              className="cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {orderUpdateError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-[#DC2626] text-xs font-semibold flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{orderUpdateError}</span>
          </div>
          <button
            type="button"
            onClick={() => setOrderUpdateError('')}
            aria-label="Dismiss order update error"
            className="cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3.5" />
          <input
            type="text"
            placeholder={lang === 'ar' ? 'بحث برقم الطلب أو اسم العميل أو الهاتف...' : 'Search by Order ID, Customer, or Phone...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl pl-10 pr-3 rtl:pl-3 rtl:pr-10 py-2.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] font-mono shadow-xs"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-white border border-[#DCE5F0] text-[#172033] text-xs rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#007AFF] cursor-pointer shadow-xs font-medium"
        >
          <option value="all">All Statuses</option>
          {ALL_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st.replace(/_/g, ' ').toUpperCase()}
            </option>
          ))}
        </select>
      </div>

      {/* Orders Table */}
      <div className="rounded-2xl border border-[#DCE5F0] bg-white overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left rtl:text-right text-xs">
            <thead className="bg-[#F5F8FC] text-[#64748B] uppercase tracking-wider text-[10px] border-b border-[#DCE5F0]">
              <tr>
                <th className="py-3 px-4">Order ID & Date</th>
                <th className="py-3 px-4">Customer & Area</th>
                <th className="py-3 px-4">Items</th>
                <th className="py-3 px-4">Total (USD)</th>
                <th className="py-3 px-4">Status & Workflow</th>
                <th className="py-3 px-4 text-right rtl:text-left">Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5F0] text-[#172033]">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-xs text-[#64748B]">
                    {lang === 'ar'
                      ? 'لا توجد طلبات مسجلة مطابقة للبحث حتى الآن.'
                      : 'No recorded orders match your current filter yet.'}
                  </td>
                </tr>
              ) : filteredOrders.map((ord) => (
                <tr key={ord.id} className="hover:bg-[#F5F8FC] transition-colors">
                  <td className="py-3 px-4">
                    <span className="font-mono font-bold text-[#007AFF] block">{ord.id}</span>
                    <span className="text-[10px] text-[#64748B]">
                      {ord.orderDate && !Number.isNaN(Date.parse(ord.orderDate))
                        ? new Date(ord.orderDate).toLocaleDateString()
                        : '—'}
                    </span>
                  </td>

                  <td className="py-3 px-4">
                    <div className="font-bold text-[#172033]">{ord.customer?.fullName || 'Customer'}</div>
                    <div className="text-[10px] text-[#64748B] font-mono">{ord.customer?.phone || '—'}</div>
                    <div className="text-[10px] text-[#64748B] truncate max-w-[150px]">{ord.customer?.cityArea || '—'}</div>
                  </td>

                  <td className="py-3 px-4">
                    <div className="max-w-[200px]">
                      {(ord.items || []).map((it, idx) => (
                        <div key={idx} className="truncate text-[11px] text-[#64748B]">
                          {Number(it.quantity) || 0}x {it.productName || 'Item'}
                        </div>
                      ))}
                    </div>
                  </td>

                  <td className="py-3 px-4 font-mono">
                    <span className="font-black text-[#172033]">${Number(ord.total) || 0}</span>
                    <span className="text-[10px] text-[#64748B] block uppercase">{ord.paymentMethod || 'COD'}</span>
                  </td>

                  <td className="py-3 px-4">
                    <select
                      value={ord.status}
                      onChange={(e) => handleStatusChange(ord.id, e.target.value as OrderStatus)}
                      className={`text-xs font-bold rounded-lg px-2.5 py-1 border focus:outline-none cursor-pointer uppercase ${
                        ord.status === 'delivered'
                          ? 'bg-emerald-50 text-[#16A34A] border-emerald-200'
                          : ord.status === 'cancelled' || ord.status === 'returned'
                          ? 'bg-red-50 text-[#DC2626] border-red-200'
                          : 'bg-[#EAF3FF] text-[#007AFF] border-[#BAE6FD]'
                      }`}
                    >
                      {ALL_STATUSES.map((st) => (
                        <option key={st} value={st} className="bg-white text-[#172033]">
                          {st.replace(/_/g, ' ').toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td className="py-3 px-4 text-right rtl:text-left">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {(ord.smsNotifications?.length || ord.status === 'delivered') && (
                        <button
                          type="button"
                          data-testid={`order-sms-preview-${ord.id}`}
                          onClick={() =>
                            openSmsPreview(
                              ord.smsNotifications?.[0] ||
                                smsLog.find((entry) => entry.orderId === ord.id) ||
                                null,
                              ord.smsNotifications?.[0] ? 'preview' : 'log'
                            )
                          }
                          className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#16A34A] transition-colors cursor-pointer"
                          title={lang === 'ar' ? 'معاينة رسالة SMS للتسليم' : 'Preview Simulated Delivery SMS'}
                          aria-label={`Preview simulated delivery SMS for order ${ord.id}`}
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedOrderForInvoice(ord)}
                        className="p-1.5 rounded-lg bg-[#F5F8FC] hover:bg-[#EAF3FF] border border-[#DCE5F0] text-[#007AFF] transition-colors cursor-pointer"
                        title="View & Print Invoice"
                        aria-label={`View and print invoice for order ${ord.id}`}
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invoice Modal */}
      {selectedOrderForInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="invoice-modal-title"
          onClick={() => setSelectedOrderForInvoice(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-2xl bg-white border border-[#DCE5F0] rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#DCE5F0]">
              <h2 id="invoice-modal-title" className="text-base font-bold text-[#172033] flex items-center gap-2">
                <Printer className="w-5 h-5 text-[#007AFF]" />
                <span>Invoice: {selectedOrderForInvoice.id}</span>
              </h2>
              <button
                type="button"
                onClick={() => setSelectedOrderForInvoice(null)}
                aria-label="Close invoice modal"
                className="p-1.5 rounded-lg text-[#64748B] hover:text-[#172033] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Printable Body */}
            <div className="p-6 rounded-2xl bg-[#F5F8FC] border border-[#DCE5F0] space-y-4 text-xs">
              <div className="flex justify-between border-b border-[#DCE5F0] pb-3">
                <div>
                  <h3 className="font-black text-[#172033] text-base">{storeSettings.storeName}</h3>
                  <p className="text-[#64748B]">{lang === 'ar' ? storeSettings.locationAr : storeSettings.locationEn} • {storeSettings.phone}</p>
                </div>
                <div className="text-right rtl:text-left font-mono">
                  <p className="font-bold text-[#007AFF]">{selectedOrderForInvoice.id}</p>
                  <p className="text-[#64748B]">
                    {selectedOrderForInvoice.orderDate &&
                    !Number.isNaN(Date.parse(selectedOrderForInvoice.orderDate))
                      ? new Date(selectedOrderForInvoice.orderDate).toLocaleDateString()
                      : '—'}
                  </p>
                </div>
              </div>

              <div>
                <p className="font-bold text-[#172033]">{selectedOrderForInvoice.customer?.fullName || 'Customer'}</p>
                <p className="text-[#64748B]">{selectedOrderForInvoice.customer?.phone || '—'}</p>
                <p className="text-[#64748B]">
                  {selectedOrderForInvoice.customer?.cityArea || '—'} — {selectedOrderForInvoice.customer?.addressLine || ''}
                </p>
              </div>

              <div className="border border-[#DCE5F0] rounded-xl overflow-hidden bg-white">
                <table className="w-full text-left rtl:text-right">
                  <thead className="bg-[#F5F8FC] text-[10px] text-[#64748B] uppercase border-b border-[#DCE5F0]">
                    <tr>
                      <th className="p-2">Item</th>
                      <th className="p-2 text-center">Qty</th>
                      <th className="p-2 text-right rtl:text-left">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5F0] text-[#172033]">
                    {(selectedOrderForInvoice.items || []).map((it, idx) => (
                      <tr key={idx}>
                        <td className="p-2">{it.productName || 'Item'}</td>
                        <td className="p-2 text-center">{Number(it.quantity) || 0}</td>
                        <td className="p-2 text-right rtl:text-left font-bold text-[#007AFF]">
                          ${(Number(it.price) || 0) * (Number(it.quantity) || 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between pt-2 border-t border-[#DCE5F0] font-bold text-sm text-[#172033]">
                <span>Grand Total:</span>
                <span className="text-[#007AFF] font-mono">${Number(selectedOrderForInvoice.total) || 0} USD</span>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-5 py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-xs shadow-xs cursor-pointer"
              >
                Print Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      <SmsSimulationModal
        isOpen={isSmsModalOpen}
        onClose={() => setIsSmsModalOpen(false)}
        lang={lang}
        storeName={storeSettings.storeName || 'ON ALAA STORE'}
        storeNameAr={storeSettings.storeNameAr}
        storePhone={storeSettings.phone || '70 773 067'}
        activeSms={activeSmsPreview}
        smsLog={smsLog}
        initialTab={smsModalTab}
        onRecordSandboxSms={(entry) => {
          const updatedLog = recordSimulatedSms(entry);
          setSmsLog(updatedLog);
          setActiveSmsPreview(entry);
        }}
        onClearLog={() => {
          clearSimulatedSmsLog();
          setSmsLog([]);
          setActiveSmsPreview(null);
        }}
      />
    </div>
  );
};
