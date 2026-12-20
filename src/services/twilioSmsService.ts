import type { Language, OrderStatus } from '../types';
import { getApiFetchCredentials, resolveApiUrl } from '../utils/apiUrlHelpers';
import type {
  TwilioConfigSummary,
  TwilioSmsDispatchRecord,
} from '../utils/twilioSmsHelpers';

export interface PublicSmsSubscription {
  id: string;
  orderId: string;
  phoneMasked: string;
  lang: 'en' | 'ar';
  active: boolean;
  lastStatusNotified?: string;
  updatedAt: string;
}

export interface OrderSmsPublicState {
  success: boolean;
  orderId: string;
  twilio: TwilioConfigSummary;
  subscriptions: PublicSmsSubscription[];
  logs: TwilioSmsDispatchRecord[];
  error?: string;
}

export interface SubscribeOrderSmsResult {
  success: boolean;
  twilio?: TwilioConfigSummary;
  subscription?: PublicSmsSubscription;
  dispatch?: TwilioSmsDispatchRecord | null;
  cooldownSkipped?: boolean;
  error?: string;
}

export interface TriggerOrderSmsResult {
  success: boolean;
  twilio?: TwilioConfigSummary;
  dispatched?: TwilioSmsDispatchRecord[];
  skippedCooldown?: number;
  cooldownActive?: boolean;
  error?: string;
}

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = resolveApiUrl(path);
  const res = await fetch(url, {
    ...init,
    credentials: getApiFetchCredentials(url),
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    return {
      ...data,
      success: false,
      error: data.error || `Request failed (${res.status})`,
    } as T;
  }
  return data;
}

export async function fetchOrderSmsPublicState(
  orderId: string
): Promise<OrderSmsPublicState> {
  return apiJson<OrderSmsPublicState>(
    `/api/sms/order-status/public-state/${encodeURIComponent(orderId.trim().toUpperCase())}`
  );
}

export async function subscribeToOrderStatusSms(params: {
  orderId: string;
  phone: string;
  currentStatus: OrderStatus;
  lang: Language;
}): Promise<SubscribeOrderSmsResult> {
  return apiJson<SubscribeOrderSmsResult>('/api/sms/order-status/subscribe', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function unsubscribeFromOrderStatusSms(params: {
  orderId: string;
  subscriptionId?: string;
}): Promise<{ success: boolean; removedCount?: number; error?: string }> {
  return apiJson<{ success: boolean; removedCount?: number; error?: string }>(
    '/api/sms/order-status/unsubscribe',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
}

export async function triggerOrderStatusSmsNow(params: {
  orderId: string;
  status: OrderStatus;
  lang: Language;
  phone?: string;
}): Promise<TriggerOrderSmsResult> {
  return apiJson<TriggerOrderSmsResult>('/api/sms/order-status/trigger', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}
