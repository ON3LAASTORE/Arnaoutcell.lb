import express, { NextFunction, Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';
import compression from 'compression';
import { GoogleGenAI } from '@google/genai';
import {
  BCRYPT_SALT_ROUNDS,
  ensureAdminCredentialRecord,
  verifyServerAdminLogin,
  ensureAdminUsersRegistry,
  verifyServerAdminUserLogin,
  rotateServerAdminUserPassword,
  writeCredentialRecord,
} from './src/utils/adminAuthServerHelpers';
import {
  ADMIN_SESSION_COOKIE_NAME,
  AdminSessionPayload,
  AdminSessionRole,
  DEFAULT_SESSION_TTL_MS,
  createAdminSessionToken,
  extractBearerOrCookieToken,
  isSameOriginMutationRequest,
  resolvePersistentOrEnvSecret,
  verifyAdminSessionToken,
  verifyFirebaseAdminIdToken,
} from './src/utils/adminSessionHelpers';
import {
  buildRestockNotificationEmail,
  buildStockNotificationDocId,
  StockNotificationRecord,
} from './src/utils/stockNotificationHelpers';
import { maskPhoneNumberForDisplay } from './src/utils/smsNotificationHelpers';
import {
  TwilioSmsDispatchRecord,
  buildOrderStatusSmsBody,
  buildSmsCooldownKey,
  getTwilioPublicConfigSummary,
  normalizePhoneToE164,
  readTwilioConfigFromEnv,
  sanitizeOrderIdForSms,
  sanitizeOrderStatusForSms,
} from './src/utils/twilioSmsHelpers';
import {
  ActivityLogEntry,
  CreateActivityLogInput,
  filterActivityLogs,
  mergeActivityLogs,
  sanitizeActivityLogEntry,
} from './src/utils/activityLogHelpers';
import {
  RESET_TOKEN_TTL_MINUTES,
  buildAdminPasswordResetEmail,
  buildAdminResetUrl,
  consumeResetTokenAndRotatePassword,
  createResetTokenRecord,
  isAuthorizedRecoveryEmail,
  isValidRecoveryEmailFormat,
  loadResetTokenStore,
  normalizeRecoveryEmail,
  saveResetTokenStore,
  sendResendPasswordResetEmail,
  validateResetTokenRecord,
} from './src/utils/passwordResetServerHelpers';
import {
  executeWithGeminiRetryAndFallback,
  parseGeminiSdkError,
} from './src/utils/geminiErrorHelpers';
import type { CatalogOverlayRecord } from './src/utils/catalogMergeHelpers';
import {
  DEFAULT_DESCRIPTION_AR,
  DEFAULT_DESCRIPTION_EN,
  sanitizeProductId,
  validateAdminProductForm,
} from './src/utils/adminProductFormHelpers';
import type { Language, Product } from './src/types';
import {
  INITIAL_BRANDS,
  INITIAL_CATEGORIES,
  INITIAL_PRODUCTS,
  INITIAL_STORE_SETTINGS,
} from './src/data/initialData';
import {
  CATALOG_ATTACHMENT_MAX_UPLOAD_BYTES,
  CATALOG_MEDIA_MAX_UPLOAD_BYTES,
  parseDataUrlAttachmentUpload,
  parseDataUrlImageUpload,
  parseMultipartFileUpload,
  parseMultipartImageUpload,
  persistCatalogAttachmentFile,
  persistCatalogMediaFile,
  promoteProductInlineMediaToDisk,
  recoverCatalogStoreInlineMedia,
  resolveExistingCatalogMediaPath,
  resolveLegacyCatalogMediaPublicFallbackPath,
  resolveSafeCatalogAttachmentPath,
  validateUploadedAttachmentBuffer,
  validateUploadedImageBuffer,
} from './src/utils/catalogMediaServerHelpers';
import {
  listCatalogAttachmentFiles,
  listCatalogMediaFiles,
  reconcileCatalogStoreWithDiskMedia,
  resolveCatalogProductAliasId,
} from './src/utils/catalogRecoveryHelpers';
import {
  type BundleDefinition,
  CURATED_BUNDLES,
  validateAndSanitizeBundleDefinitions,
} from './src/utils/bundleHelpers';
import {
  buildRouteSeoMetadata,
  parseDynamicNavigationLocation,
  parseProductDeepLink,
} from './src/utils/seoMetaHelpers';
import {
  buildStructuredDataGraph,
  collectProductSchemaImages,
} from './src/utils/seoSchemaHelpers';
import {
  extractInlineProductDataImage,
  generateProductOgSvgCard,
  injectRouteSeoIntoHtml,
} from './src/utils/seoHtmlInjector';
import {
  isValidWishlistShareId,
  sanitizeSharedProductIds,
} from './src/utils/wishlistHelpers';

// Load environment variables (override stale process values when .env is updated)
dotenv.config({ override: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveWritableRuntimeDir(): { dir: string; isEphemeral: boolean } {
  const configured = process.env.STORE_DATA_DIR?.trim();
  if (configured) {
    try {
      fs.mkdirSync(configured, { recursive: true });
      fs.accessSync(configured, fs.constants.W_OK);
      return { dir: path.resolve(configured), isEphemeral: Boolean(process.env.VERCEL) };
    } catch {
      // Fall through to probing __dirname or /tmp
    }
  }

  if (!process.env.VERCEL) {
    try {
      fs.accessSync(__dirname, fs.constants.W_OK);
      return { dir: __dirname, isEphemeral: false };
    } catch {
      // Read-only deployment directory (e.g., serverless container)
    }
  }

  const tmpDir = path.resolve('/tmp', 'onalaa_store');
  try {
    fs.mkdirSync(tmpDir, { recursive: true });
  } catch {
    // Ignore if /tmp already exists
  }
  return { dir: tmpDir, isEphemeral: true };
}

const RUNTIME_DIR_INFO = resolveWritableRuntimeDir();
const RUNTIME_DATA_DIR = RUNTIME_DIR_INFO.dir;
const IS_EPHEMERAL_RUNTIME_FS = RUNTIME_DIR_INFO.isEphemeral;

function resolveReadableSeedFile(fileName: string): string {
  const runtimePath = path.resolve(RUNTIME_DATA_DIR, fileName);
  if (fs.existsSync(runtimePath)) {
    return runtimePath;
  }
  const bundledPath = path.resolve(__dirname, fileName);
  return fs.existsSync(bundledPath) ? bundledPath : runtimePath;
}

// In-memory media store for rendered canvas marketing images (serves public URLs for Meta Graph API)
interface StoredMedia {
  id: string;
  buffer: Buffer;
  contentType: string;
  createdAt: number;
}
const mediaRegistry = new Map<string, StoredMedia>();

// Secure file-based or memory credential store for Social Accounts (tokens never exposed to frontend)
interface SecureSocialAccount {
  platform: 'facebook' | 'instagram' | 'telegram' | 'x' | 'whatsapp' | 'whatsapp_status' | 'tiktok';
  displayName: string;
  accountHandle?: string;
  isConnected: boolean;
  directPublishSupported: boolean;
  directPublishEnabled: boolean;
  // Facebook / Instagram credentials
  pageId?: string;
  pageName?: string;
  pageAccessToken?: string;
  instagramAccountId?: string;
  instagramUsername?: string;
  appId?: string;
  appSecret?: string;
  // Telegram credentials
  telegramBotToken?: string;
  telegramChannelId?: string;
  // X (Twitter) credentials
  twitterApiKey?: string;
  twitterApiSecret?: string;
  twitterAccessToken?: string;
  twitterAccessSecret?: string;
  lastSyncedAt?: string;
  lastVerifiedAt?: string;
  permissions?: string[];
}

const SECURE_STORE_FILE = path.resolve(RUNTIME_DATA_DIR, '.social_credentials.json');

function loadSecureAccounts(): Map<string, SecureSocialAccount> {
  const map = new Map<string, SecureSocialAccount>();
  try {
    const readableStore = resolveReadableSeedFile('.social_credentials.json');
    if (fs.existsSync(readableStore)) {
      const raw = fs.readFileSync(readableStore, 'utf-8');
      const data = JSON.parse(raw);
      if (Array.isArray(data)) {
        for (const item of data) {
          map.set(item.platform, item);
        }
      }
    }
  } catch (err) {
    console.warn('Notice: initialized fresh social credentials store.');
  }

  // Fallback defaults from environment variables if present
  if (!map.has('facebook')) {
    map.set('facebook', {
      platform: 'facebook',
      displayName: 'Facebook Page & Marketplace',
      accountHandle: process.env.FACEBOOK_PAGE_NAME || 'ON ALAA STORE Lebanon',
      pageId: process.env.FACEBOOK_PAGE_ID || '',
      pageAccessToken: process.env.FACEBOOK_PAGE_ACCESS_TOKEN || '',
      isConnected: Boolean(process.env.FACEBOOK_PAGE_ACCESS_TOKEN),
      directPublishSupported: true,
      directPublishEnabled: true,
    });
  }

  const existingIg = map.get('instagram');
  if (!existingIg || !existingIg.accountHandle || existingIg.accountHandle === '@arnaoutstore' || existingIg.accountHandle === '@m.arnaoutcell') {
    map.set('instagram', {
      platform: 'instagram',
      displayName: 'Instagram Business – ON ALAA STORE',
      accountHandle: '@onalaastore.lb',
      instagramAccountId: existingIg?.instagramAccountId || process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID || '',
      pageAccessToken: existingIg?.pageAccessToken || process.env.INSTAGRAM_ACCESS_TOKEN || process.env.FACEBOOK_PAGE_ACCESS_TOKEN || '',
      isConnected: Boolean((existingIg?.instagramAccountId || process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID) && (existingIg?.pageAccessToken || process.env.INSTAGRAM_ACCESS_TOKEN || process.env.FACEBOOK_PAGE_ACCESS_TOKEN)),
      directPublishSupported: true,
      directPublishEnabled: true,
      pageName: 'ON ALAA STORE',
    });
  }

  if (!map.has('telegram')) {
    map.set('telegram', {
      platform: 'telegram',
      displayName: 'Telegram Channel Broadcast',
      accountHandle: process.env.TELEGRAM_CHANNEL_ID || '@onalaastore_lb',
      telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
      telegramChannelId: process.env.TELEGRAM_CHANNEL_ID || '',
      isConnected: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHANNEL_ID),
      directPublishSupported: true,
      directPublishEnabled: true,
    });
  }

  return map;
}

function saveSecureAccounts(map: Map<string, SecureSocialAccount>) {
  try {
    const list = Array.from(map.values());
    fs.writeFileSync(SECURE_STORE_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist secure credentials:', err);
  }
}

const secureAccounts = loadSecureAccounts();

// Post History Logs
interface SocialPublishLog {
  id: string;
  postId: string;
  productId: string;
  productName: string;
  platforms: string[];
  results: Record<string, {
    success: boolean;
    message: string;
    postId?: string;
    postUrl?: string;
    timestamp: string;
    errorDetails?: string;
  }>;
  caption: string;
  imageUrl?: string;
  createdAt: string;
}

const PUBLISH_LOGS_FILE = path.resolve(RUNTIME_DATA_DIR, '.social_publish_logs.json');
function loadPublishLogs(): SocialPublishLog[] {
  try {
    const readableFile = resolveReadableSeedFile('.social_publish_logs.json');
    if (fs.existsSync(readableFile)) {
      return JSON.parse(fs.readFileSync(readableFile, 'utf-8'));
    }
  } catch {}
  return [];
}

function savePublishLogs(logs: SocialPublishLog[]) {
  try {
    fs.writeFileSync(PUBLISH_LOGS_FILE, JSON.stringify(logs.slice(0, 100), null, 2), 'utf-8');
  } catch {}
}

let publishLogs: SocialPublishLog[] = loadPublishLogs();

const ADMIN_CREDENTIALS_FILE = path.resolve(RUNTIME_DATA_DIR, '.admin_credentials.json');
const ADMIN_USERS_FILE = path.resolve(RUNTIME_DATA_DIR, '.admin_users.json');
const ADMIN_ACTIVITY_LOGS_FILE = path.resolve(RUNTIME_DATA_DIR, '.admin_activity_logs.json');
const ADMIN_RESET_TOKENS_FILE = path.resolve(RUNTIME_DATA_DIR, '.admin_reset_tokens.json');
const ADMIN_EMAIL_OUTBOX_FILE = path.resolve(RUNTIME_DATA_DIR, '.admin_email_outbox.json');
const RESTOCK_STORE_FILE = path.resolve(RUNTIME_DATA_DIR, '.restock_notifications.json');
const MAX_SERVER_ACTIVITY_LOGS = 1000;

function loadAdminActivityLogs(): ActivityLogEntry[] {
  try {
    const readableLogs = resolveReadableSeedFile('.admin_activity_logs.json');
    if (fs.existsSync(readableLogs)) {
      const parsed = JSON.parse(fs.readFileSync(readableLogs, 'utf-8'));
      if (Array.isArray(parsed)) {
        return mergeActivityLogs(
          parsed.map((item) => sanitizeActivityLogEntry(item)),
          [],
          MAX_SERVER_ACTIVITY_LOGS
        );
      }
    }
  } catch {
    // Fallback to clean seed inspection
  }

  // Initial seed: if .admin_credentials.json already holds a rotated user credential,
  // record its verified timestamp in the security audit trail on first boot.
  const seeded: ActivityLogEntry[] = [];
  try {
    if (fs.existsSync(ADMIN_CREDENTIALS_FILE)) {
      const credRaw = JSON.parse(fs.readFileSync(ADMIN_CREDENTIALS_FILE, 'utf-8')) as {
        source?: string;
        updatedAt?: string;
        algorithm?: string;
      };
      if (credRaw?.source === 'user' && credRaw?.updatedAt) {
        seeded.push(
          sanitizeActivityLogEntry({
            id: `audit-seed-pwd-${Date.parse(credRaw.updatedAt) || Date.now()}`,
            action: 'password_changed',
            titleEn: 'Administrator password updated',
            titleAr: 'تم تحديث كلمة مرور المدير',
            category: 'security',
            severity: 'critical',
            target: 'Administrator Account (admin)',
            details: `Credential rotated and salted with ${credRaw.algorithm || 'bcrypt'} (cost factor 12). Plaintext never stored.`,
            actor: {
              name: '3Laa Hassan',
              username: 'admin',
              role: 'super_admin',
              email: 'admin@arnaoutcell.com',
            },
            source: 'server',
            timestamp: credRaw.updatedAt,
          })
        );
      }
    }
  } catch {
    // Ignore seed lookup errors
  }

  return seeded;
}

function saveAdminActivityLogs(logs: ActivityLogEntry[]): void {
  try {
    fs.writeFileSync(
      ADMIN_ACTIVITY_LOGS_FILE,
      JSON.stringify(logs.slice(0, MAX_SERVER_ACTIVITY_LOGS), null, 2),
      'utf-8'
    );
  } catch (err) {
    console.warn('Notice: could not persist admin activity logs store:', err);
  }
}

let adminActivityLogs: ActivityLogEntry[] = loadAdminActivityLogs();
if (adminActivityLogs.length > 0 && !fs.existsSync(ADMIN_ACTIVITY_LOGS_FILE)) {
  saveAdminActivityLogs(adminActivityLogs);
}

function appendServerActivityLog(input: CreateActivityLogInput): ActivityLogEntry {
  const entry = sanitizeActivityLogEntry({
    ...input,
    source: input.source || 'server',
  });
  adminActivityLogs = mergeActivityLogs([entry], adminActivityLogs, MAX_SERVER_ACTIVITY_LOGS);
  saveAdminActivityLogs(adminActivityLogs);
  return entry;
}

interface ServerRestockDispatchLog {
  id: string;
  productId: string;
  productName: string;
  recipientCount: number;
  emails: string[];
  channel: 'resend' | 'webhook' | 'automated_queue';
  subjectSample?: string;
  dispatchedAt: string;
}

interface RestockStoreState {
  subscriptions: StockNotificationRecord[];
  logs: ServerRestockDispatchLog[];
}

function loadRestockStore(): RestockStoreState {
  try {
    if (fs.existsSync(RESTOCK_STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(RESTOCK_STORE_FILE, 'utf-8'));
      return {
        subscriptions: Array.isArray(parsed?.subscriptions) ? parsed.subscriptions : [],
        logs: Array.isArray(parsed?.logs) ? parsed.logs : [],
      };
    }
  } catch {
    // Fallback to clean state
  }
  return { subscriptions: [], logs: [] };
}

function saveRestockStore(state: RestockStoreState): void {
  try {
    fs.writeFileSync(
      RESTOCK_STORE_FILE,
      JSON.stringify(
        {
          subscriptions: state.subscriptions.slice(0, 1000),
          logs: state.logs.slice(0, 200),
        },
        null,
        2
      ),
      'utf-8'
    );
  } catch (err) {
    console.warn('Notice: could not persist restock notification store:', err);
  }
}

const restockStore = loadRestockStore();

const TWILIO_SMS_STORE_FILE = path.resolve(RUNTIME_DATA_DIR, '.twilio_sms_store.json');

interface TwilioSmsSubscriptionRecord {
  id: string;
  orderId: string;
  phoneE164: string;
  phoneMasked: string;
  lang: 'en' | 'ar';
  active: boolean;
  lastStatusNotified?: string;
  createdAt: string;
  updatedAt: string;
}

interface TwilioSmsStoreState {
  subscriptions: TwilioSmsSubscriptionRecord[];
  logs: TwilioSmsDispatchRecord[];
}

function loadTwilioSmsStore(): TwilioSmsStoreState {
  try {
    if (fs.existsSync(TWILIO_SMS_STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TWILIO_SMS_STORE_FILE, 'utf-8'));
      if (parsed && Array.isArray(parsed.subscriptions) && Array.isArray(parsed.logs)) {
        return parsed as TwilioSmsStoreState;
      }
    }
  } catch (err) {
    console.warn('Notice: could not read Twilio SMS store:', err);
  }
  return { subscriptions: [], logs: [] };
}

function saveTwilioSmsStore(state: TwilioSmsStoreState): void {
  try {
    fs.writeFileSync(
      TWILIO_SMS_STORE_FILE,
      JSON.stringify(
        {
          subscriptions: state.subscriptions.slice(0, 500),
          logs: state.logs.slice(0, 250),
        },
        null,
        2
      ),
      'utf-8'
    );
  } catch (err) {
    console.warn('Notice: could not persist Twilio SMS store:', err);
  }
}

const twilioSmsStore = loadTwilioSmsStore();
const smsIpRateLimits = new Map<string, number[]>();
const smsCooldownMap = new Map<string, number>();
const SMS_IP_WINDOW_MS = 10 * 60 * 1000;
const SMS_IP_MAX_REQUESTS = 15;
const SMS_COOLDOWN_MS = 60 * 1000;

function checkSmsIpRateLimit(ip: string): boolean {
  const now = Date.now();
  const key = (ip || 'unknown').slice(0, 64);
  const recent = (smsIpRateLimits.get(key) || []).filter((ts) => now - ts < SMS_IP_WINDOW_MS);
  if (recent.length >= SMS_IP_MAX_REQUESTS) {
    smsIpRateLimits.set(key, recent);
    return false;
  }
  recent.push(now);
  smsIpRateLimits.set(key, recent);
  return true;
}

async function dispatchOrderStatusTwilioSms(params: {
  orderId: string;
  status: NonNullable<ReturnType<typeof sanitizeOrderStatusForSms>>;
  phoneE164: string;
  lang: 'en' | 'ar';
  triggerSource: TwilioSmsDispatchRecord['triggerSource'];
}): Promise<TwilioSmsDispatchRecord> {
  const twilioConfig = readTwilioConfigFromEnv(process.env);
  const trackingUrl = process.env.APP_URL || '';
  const sms = buildOrderStatusSmsBody({
    orderId: params.orderId,
    status: params.status,
    lang: params.lang,
    trackingUrl,
  });

  const nowIso = new Date().toISOString();
  const recordId = `TW-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const phoneMasked = maskPhoneNumberForDisplay(params.phoneE164);

  let record: TwilioSmsDispatchRecord = {
    id: recordId,
    orderId: params.orderId,
    status: params.status,
    recipientPhoneMasked: phoneMasked,
    lang: params.lang,
    body: sms.body,
    charCount: sms.charCount,
    segmentCount: sms.segmentCount,
    encoding: sms.encoding,
    deliveryMode: twilioConfig.configured ? 'twilio_live' : 'twilio_preview',
    dispatchStatus: twilioConfig.configured ? 'queued' : 'preview_logged',
    triggerSource: params.triggerSource,
    createdAt: nowIso,
  };

  if (twilioConfig.configured) {
    try {
      const formBody = new URLSearchParams();
      formBody.set('To', params.phoneE164);
      formBody.set('Body', sms.body);
      if (twilioConfig.messagingServiceSid) {
        formBody.set('MessagingServiceSid', twilioConfig.messagingServiceSid);
      } else {
        formBody.set('From', twilioConfig.fromNumber);
      }

      const authHeader = Buffer.from(
        `${twilioConfig.accountSid}:${twilioConfig.authToken}`,
        'utf-8'
      ).toString('base64');

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const twilioResp = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
            twilioConfig.accountSid
          )}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${authHeader}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: formBody.toString(),
            signal: controller.signal,
          }
        );

        const data = (await twilioResp.json().catch(() => ({}))) as {
          sid?: string;
          status?: string;
          message?: string;
        };

        if (twilioResp.ok && data.sid) {
          record = {
            ...record,
            twilioMessageSid: data.sid,
            dispatchStatus: data.status === 'sent' ? 'sent' : 'queued',
          };
        } else {
          record = {
            ...record,
            dispatchStatus: 'failed',
            errorMessage:
              typeof data.message === 'string'
                ? data.message.slice(0, 180)
                : `Twilio responded with HTTP ${twilioResp.status}`,
          };
        }
      } finally {
        clearTimeout(timeoutId);
      }
    } catch (err) {
      record = {
        ...record,
        dispatchStatus: 'failed',
        errorMessage:
          err instanceof Error && err.name === 'AbortError'
            ? 'Twilio API request timed out.'
            : 'Unable to reach Twilio SMS API.',
      };
    }
  }

  twilioSmsStore.logs.unshift(record);
  saveTwilioSmsStore(twilioSmsStore);
  return record;
}

const CATALOG_PRODUCTS_FILE = path.resolve(RUNTIME_DATA_DIR, '.catalog_products.json');
const CATALOG_BUNDLES_FILE = path.resolve(RUNTIME_DATA_DIR, '.catalog_bundles.json');
const CATALOG_MEDIA_DIR = path.resolve(RUNTIME_DATA_DIR, '.catalog_media');
const BUNDLED_CATALOG_MEDIA_DIR = path.resolve(__dirname, '.catalog_media');
const CATALOG_ATTACHMENTS_DIR = path.resolve(RUNTIME_DATA_DIR, '.catalog_attachments');
const BUNDLED_CATALOG_ATTACHMENTS_DIR = path.resolve(__dirname, '.catalog_attachments');

function loadCatalogBundlesStore(): BundleDefinition[] {
  try {
    const readablePath = resolveReadableSeedFile('.catalog_bundles.json');
    if (fs.existsSync(readablePath)) {
      const parsed = JSON.parse(fs.readFileSync(readablePath, 'utf-8')) as unknown;
      const rawList = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && 'bundles' in parsed
          ? (parsed as { bundles?: unknown }).bundles
          : null;
      const check = validateAndSanitizeBundleDefinitions(rawList);
      if (check.ok) {
        return check.bundles;
      }
    }
  } catch {
    // Fall back to curated defaults
  }
  return [...CURATED_BUNDLES];
}

function saveCatalogBundlesStore(bundles: BundleDefinition[]): boolean {
  try {
    fs.mkdirSync(path.dirname(CATALOG_BUNDLES_FILE), { recursive: true });
    fs.writeFileSync(
      CATALOG_BUNDLES_FILE,
      JSON.stringify({ bundles, updatedAtMs: Date.now() }, null, 2),
      'utf-8'
    );
    return true;
  } catch (err) {
    console.error('Failed to persist catalog bundles store:', err);
    return false;
  }
}

let catalogBundlesStore: BundleDefinition[] = loadCatalogBundlesStore();

interface CatalogStoreState {
  records: CatalogOverlayRecord[];
  deletedIds: string[];
}

function loadCatalogStore(): CatalogStoreState {
  try {
    const readableCatalog = resolveReadableSeedFile('.catalog_products.json');
    if (fs.existsSync(readableCatalog)) {
      const parsed = JSON.parse(fs.readFileSync(readableCatalog, 'utf-8')) as Partial<CatalogStoreState>;
      const records = Array.isArray(parsed?.records)
        ? parsed.records.filter(
            (r): r is CatalogOverlayRecord =>
              Boolean(r && typeof r === 'object' && r.product && typeof r.product.id === 'string')
          )
        : [];
      const deletedIds = Array.isArray(parsed?.deletedIds)
        ? Array.from(
            new Set(
              parsed.deletedIds
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => id.trim())
            )
          )
        : [];
      return { records, deletedIds };
    }
  } catch {
    // Initialize fresh catalog overlay store
  }
  return { records: [], deletedIds: [] };
}

function saveCatalogStoreWithDetails(state: CatalogStoreState): {
  ok: boolean;
  code?: string;
  error?: string;
} {
  try {
    fs.mkdirSync(path.dirname(CATALOG_PRODUCTS_FILE), { recursive: true });
    fs.writeFileSync(
      CATALOG_PRODUCTS_FILE,
      JSON.stringify(
        {
          records: state.records.slice(0, 500),
          deletedIds: state.deletedIds.slice(0, 500),
        },
        null,
        2
      ),
      'utf-8'
    );
    return { ok: true };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : undefined;
    const message = err instanceof Error ? err.message : String(err);
    console.error('Failed to persist catalog products store:', {
      filePath: CATALOG_PRODUCTS_FILE,
      isEphemeralFs: IS_EPHEMERAL_RUNTIME_FS,
      code,
      message,
      error: err,
    });
    return { ok: false, code, error: message };
  }
}

function saveCatalogStore(state: CatalogStoreState): boolean {
  return saveCatalogStoreWithDetails(state).ok;
}

const catalogStore: CatalogStoreState = loadCatalogStore();
try {
  const initialInlineRecovery = recoverCatalogStoreInlineMedia(catalogStore, CATALOG_MEDIA_DIR);
  const diskMediaRecovery = reconcileCatalogStoreWithDiskMedia(catalogStore, CATALOG_MEDIA_DIR);
  if (initialInlineRecovery.recoveredCount > 0 || diskMediaRecovery.changed) {
    saveCatalogStore(catalogStore);
    if (initialInlineRecovery.recoveredCount > 0) {
      console.info(
        `Recovered ${initialInlineRecovery.recoveredCount} inline product image(s) to .catalog_media for: ${initialInlineRecovery.updatedProductIds.join(', ')}`
      );
    }
    if (diskMediaRecovery.changed) {
      console.info(
        `Reconciled disk catalog media (.catalog_media): added=[${diskMediaRecovery.addedIds.join(', ')}], repaired=[${diskMediaRecovery.repairedIds.join(', ')}]`
      );
    }
  }
} catch (recoveryErr) {
  console.error('Notice: initial catalog media recovery skipped:', recoveryErr);
}

const SHARED_WISHLISTS_FILE = path.resolve(RUNTIME_DATA_DIR, '.shared_wishlists.json');

interface ServerSharedWishlistRecord {
  id: string;
  productIds: string[];
  itemCount: number;
  lang: 'en' | 'ar';
  createdAt: string;
}

function loadSharedWishlistsStore(): Record<string, ServerSharedWishlistRecord> {
  try {
    const readableWishlist = resolveReadableSeedFile('.shared_wishlists.json');
    if (fs.existsSync(readableWishlist)) {
      const parsed = JSON.parse(fs.readFileSync(readableWishlist, 'utf-8')) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const cleanMap: Record<string, ServerSharedWishlistRecord> = {};
        for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
          if (!isValidWishlistShareId(id) || !entry || typeof entry !== 'object') continue;
          const rec = entry as Partial<ServerSharedWishlistRecord>;
          const cleanIds = sanitizeSharedProductIds(
            Array.isArray(rec.productIds) ? rec.productIds : []
          );
          if (cleanIds.length === 0) continue;
          cleanMap[id.trim()] = {
            id: id.trim(),
            productIds: cleanIds,
            itemCount: cleanIds.length,
            lang: rec.lang === 'ar' ? 'ar' : 'en',
            createdAt:
              typeof rec.createdAt === 'string' && rec.createdAt.trim()
                ? rec.createdAt
                : new Date().toISOString(),
          };
        }
        return cleanMap;
      }
    }
  } catch {
    // Initialize fresh shared wishlists store
  }
  return {};
}

function saveSharedWishlistsStore(store: Record<string, ServerSharedWishlistRecord>): boolean {
  try {
    const entries = Object.entries(store).slice(-500);
    fs.writeFileSync(
      SHARED_WISHLISTS_FILE,
      JSON.stringify(Object.fromEntries(entries), null, 2),
      'utf-8'
    );
    return true;
  } catch (err) {
    console.error('Failed to persist shared wishlists store:', err);
    return false;
  }
}

const sharedWishlistsStore: Record<string, ServerSharedWishlistRecord> = loadSharedWishlistsStore();
const SERVER_PORT = parseInt(process.env.PORT || '3000', 10);

export async function createServerApp(options?: { attachFrontend?: boolean }) {
  const app = express();
  app.set('trust proxy', 1);
  const adminSessionSecret = resolvePersistentOrEnvSecret(
    process.env.ADMIN_SESSION_SECRET,
    path.resolve(RUNTIME_DATA_DIR, '.admin_session_secret')
  );

  const resolveFirebaseProjectId = (): string => {
    const envProject = process.env.VITE_FIREBASE_PROJECT_ID?.trim();
    if (envProject) return envProject;
    try {
      const cfgRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
      const cfg = JSON.parse(cfgRaw) as { projectId?: string };
      if (typeof cfg?.projectId === 'string' && cfg.projectId.trim()) {
        return cfg.projectId.trim();
      }
    } catch {
      // Fallback to default project ID
    }
    return 'gen-lang-client-0031383285';
  };

  const resolveFirebaseDatabaseId = (): string => {
    const envDb = process.env.VITE_FIREBASE_DATABASE_ID?.trim();
    if (envDb) return envDb;
    try {
      const cfgRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
      const cfg = JSON.parse(cfgRaw) as { firestoreDatabaseId?: string };
      if (typeof cfg?.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()) {
        return cfg.firestoreDatabaseId.trim();
      }
    } catch {
      // Fallback to default database id
    }
    return 'ai-studio-marnaoutcellprem-6629f884-c968-499b-93cd-3c6b634467cb';
  };

  const resolveFirebaseApiKey = (): string => {
    const envKey = process.env.VITE_FIREBASE_API_KEY?.trim();
    if (envKey) return envKey;
    try {
      const cfgRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
      const cfg = JSON.parse(cfgRaw) as { apiKey?: string };
      if (typeof cfg?.apiKey === 'string' && cfg.apiKey.trim()) {
        return cfg.apiKey.trim();
      }
    } catch {
      // Optional key fallback
    }
    return '';
  };

  const isAuthorizedFirebaseAdminEmail = (email?: string | null): boolean => {
    const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!normalized) return false;
    const configuredAdminEmail = process.env.VITE_ADMIN_EMAIL?.trim().toLowerCase();
    return (
      normalized === 'optimatech.lb@gmail.com' ||
      normalized === 'alaa@onalaastore.com' ||
      normalized === 'admin@arnaoutcell.com' ||
      normalized === 'admin@onalaastore.com' ||
      (Boolean(configuredAdminEmail) && normalized === configuredAdminEmail)
    );
  };

  const buildAllowedCorsOriginSet = (): Set<string> => {
    const origins = new Set<string>([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);
    const candidates = [
      process.env.APP_URL,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
      ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
    ];
    for (const candidate of candidates) {
      const trimmed = typeof candidate === 'string' ? candidate.trim() : '';
      if (!trimmed) continue;
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          origins.add(parsed.origin.toLowerCase());
        }
      } catch {
        // Ignore invalid origin strings
      }
    }
    return origins;
  };

  const allowedCorsOrigins = buildAllowedCorsOriginSet();

  const isAllowedCorsOrigin = (originHeader: string, req: Request): boolean => {
    try {
      const parsed = new URL(originHeader);
      const originLower = parsed.origin.toLowerCase();
      if (allowedCorsOrigins.has(originLower)) {
        return true;
      }
      const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
      const requestHost = (forwardedHost || req.get('host') || '').trim().toLowerCase();
      if (requestHost && parsed.host.toLowerCase() === requestHost) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const resolveAdminSessionRole = (rawRole?: string): AdminSessionRole => {
    if (rawRole === 'super_admin' || rawRole === 'manager' || rawRole === 'editor') {
      return rawRole;
    }
    if (rawRole === 'order_manager' || rawRole === 'inventory_manager') {
      return 'manager';
    }
    if (rawRole === 'product_manager') {
      return 'editor';
    }
    return 'super_admin';
  };

  const isHttpsRequest = (req: Request): boolean => {
    const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    const originHeader = req.get('origin')?.trim().toLowerCase() || '';
    const refererHeader = req.get('referer')?.trim().toLowerCase() || '';
    return Boolean(
      req.secure ||
        req.protocol === 'https' ||
        forwardedProto === 'https' ||
        originHeader.startsWith('https://') ||
        refererHeader.startsWith('https://')
    );
  };

  const setAdminSessionCookie = (req: Request, res: Response, token: string): void => {
    const isHttps = isHttpsRequest(req);
    const attrs = [
      `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'Path=/',
      `Max-Age=${Math.floor(DEFAULT_SESSION_TTL_MS / 1000)}`,
      'HttpOnly',
    ];
    if (isHttps) {
      attrs.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      attrs.push('SameSite=Lax');
    }
    res.setHeader('Set-Cookie', attrs.join('; '));
  };

  const clearAdminSessionCookie = (req: Request, res: Response): void => {
    const isHttps = isHttpsRequest(req);
    const attrs = [
      `${ADMIN_SESSION_COOKIE_NAME}=`,
      'Path=/',
      'Max-Age=0',
      'HttpOnly',
    ];
    if (isHttps) {
      attrs.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      attrs.push('SameSite=Lax');
    }
    res.setHeader('Set-Cookie', attrs.join('; '));
  };

  const requireAdminAuth = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const drainAndRespond = (status: number, error: string, code: string) => {
      if (!req.readableEnded) {
        req.resume();
      }
      res.status(status).json({ success: false, error, code });
    };

    const { token, source } = extractBearerOrCookieToken({
      authorization: typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
      cookie: typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined,
    });
    const firebaseHeaderToken =
      typeof req.headers['x-firebase-id-token'] === 'string'
        ? req.headers['x-firebase-id-token'].trim()
        : '';

    if (!token && !firebaseHeaderToken) {
      drainAndRespond(401, 'Administrator authentication required.', 'ADMIN_AUTH_REQUIRED');
      return;
    }

    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    const hasCustomXhrHeader = Boolean(
      typeof req.headers['x-requested-with'] === 'string' && req.headers['x-requested-with'].trim()
    );
    const allowedCrossOriginMutation =
      Boolean(originHeader) && isAllowedCorsOrigin(originHeader, req) && hasCustomXhrHeader;

    if (
      source === 'cookie' &&
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase()) &&
      !isSameOriginMutationRequest(req.headers) &&
      !allowedCrossOriginMutation
    ) {
      drainAndRespond(403, 'Cross-site mutation request rejected.', 'CROSS_SITE_REJECTED');
      return;
    }

    if (token) {
      const payload = verifyAdminSessionToken(token, adminSessionSecret);
      if (payload) {
        (req as Request & { adminSession?: AdminSessionPayload }).adminSession = payload;
        next();
        return;
      }
    }

    // Stateless Firebase Admin ID Token fallback (works cleanly across Vercel cold starts)
    const candidateFirebaseToken =
      firebaseHeaderToken || (source === 'bearer' && token ? token : '');
    if (candidateFirebaseToken) {
      try {
        const claims = await verifyFirebaseAdminIdToken(
          candidateFirebaseToken,
          resolveFirebaseProjectId()
        );
        if (claims && claims.email_verified === true) {
          if (claims.admin === true || isAuthorizedFirebaseAdminEmail(claims.email)) {
            (req as Request & { adminSession?: AdminSessionPayload }).adminSession = {
              email: claims.email!,
              role: 'super_admin',
              authType: 'firebase',
              iat: claims.iat * 1000,
              exp: claims.exp * 1000,
            };
            next();
            return;
          }
          drainAndRespond(403, 'Admin privileges required.', 'ADMIN_FORBIDDEN');
          return;
        }
      } catch {
        // Fall through to structured 401 response below
      }
    }

    drainAndRespond(401, 'Invalid or expired administrator session.', 'INVALID_ADMIN_SESSION');
  };

  // Ensure bcrypt credential stores are initialized without failing on read-only environments
  try {
    await ensureAdminCredentialRecord({
      credentialsFilePath: ADMIN_CREDENTIALS_FILE,
    });
    await ensureAdminUsersRegistry({
      usersFilePath: ADMIN_USERS_FILE,
      envAlaaPassword: process.env.ADMIN_ALAA_PASSWORD,
    });
  } catch (initErr) {
    console.warn('Notice: admin credential file store init skipped:', initErr);
  }

  // Enable allowlisted CORS for same-origin and configured external Store Server frontends
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (originHeader && isAllowedCorsOrigin(originHeader, req)) {
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, X-Firebase-Id-Token'
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Enable gzip/deflate compression for all API and static responses (> 1KB)
  app.use(compression({ level: 6, threshold: 1024 }));

  // Body parsers with large limit for canvas image and attachment uploads
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // =========================================================================
  // 0. ADMIN AUTHENTICATION ROUTES (bcrypt-hashed .env & portal user credentials)
  // =========================================================================
  app.get('/api/admin/auth/status', async (_req: Request, res: Response) => {
    try {
      const record = await ensureAdminCredentialRecord({
        credentialsFilePath: ADMIN_CREDENTIALS_FILE,
      });
      const registry = await ensureAdminUsersRegistry({
        usersFilePath: ADMIN_USERS_FILE,
        envAlaaPassword: process.env.ADMIN_ALAA_PASSWORD,
      });
      res.json({
        initialized: Boolean(record || registry?.alaa || registry?.admin),
        algorithm: 'bcrypt',
      });
    } catch {
      res.status(500).json({ initialized: false, algorithm: 'bcrypt' });
    }
  });

  app.get('/api/admin/auth/session', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { token } = extractBearerOrCookieToken({
      authorization: typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
      cookie: typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined,
    });
    if (!token) {
      res.json({ authenticated: false });
      return;
    }
    const payload = verifyAdminSessionToken(token, adminSessionSecret);
    if (!payload) {
      res.json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      token,
      session: {
        email: payload.email,
        role: payload.role,
        authType: payload.authType,
      },
    });
  });

  app.post('/api/admin/auth/verify', async (req: Request, res: Response) => {
    try {
      const candidate = typeof req.body?.password === 'string' ? req.body.password : '';
      const requestedUsername =
        typeof req.body?.username === 'string' && req.body.username.trim()
          ? req.body.username.trim().toLowerCase()
          : 'admin';
      const requestedRole = typeof req.body?.role === 'string' ? req.body.role : 'super_admin';

      if (!candidate) {
        res.status(400).json({ valid: false, error: 'Password is required.' });
        return;
      }

      // Check per-user bcrypt account registry first (e.g. 'admin', 'Alaa' -> super_admin + full_stock)
      const userAccountCheck = await verifyServerAdminUserLogin({
        username: requestedUsername,
        candidate,
        usersFilePath: ADMIN_USERS_FILE,
        envAlaaPassword: process.env.ADMIN_ALAA_PASSWORD,
      });

      if (userAccountCheck.accountFound) {
        if (userAccountCheck.valid && userAccountCheck.user) {
          const verifiedUser = userAccountCheck.user;
          appendServerActivityLog({
            action: 'auth_login_success',
            titleEn: `Administrator signed in (${verifiedUser.username})`,
            titleAr: `تم تسجيل دخول المدير (${verifiedUser.username}) بنجاح`,
            category: 'security',
            severity: 'info',
            target: `Admin Portal (${verifiedUser.username})`,
            details: `Verified bcrypt authentication succeeded for ${verifiedUser.role} with permissions: ${verifiedUser.permissions.join(', ')}.`,
            actor: {
              name: verifiedUser.name,
              username: verifiedUser.username,
              role: verifiedUser.role,
              email: verifiedUser.email,
            },
            source: 'server',
          });

          const token = createAdminSessionToken(
            {
              email: verifiedUser.email,
              role: resolveAdminSessionRole(verifiedUser.role),
              authType: 'password',
            },
            adminSessionSecret
          );
          setAdminSessionCookie(req, res, token);
          res.json({
            valid: true,
            token,
            user: verifiedUser,
          });
          return;
        }

        appendServerActivityLog({
          action: 'auth_login_failed',
          titleEn: 'Failed administrator login attempt',
          titleAr: 'محاولة تسجيل دخول فاشلة للمدير',
          category: 'security',
          severity: 'warning',
          target: `Admin Portal (${requestedUsername})`,
          details: 'Invalid administrator password submitted for provisioned user account.',
          actor: {
            name: requestedUsername === 'alaa' ? 'Alaa' : requestedUsername,
            username: requestedUsername,
            role: requestedRole as ActivityLogEntry['actor']['role'],
          },
          source: 'server',
        });
        res.json({ valid: false });
        return;
      }

      const valid = await verifyServerAdminLogin({
        candidate,
        credentialsFilePath: ADMIN_CREDENTIALS_FILE,
      });

      if (valid) {
        appendServerActivityLog({
          action: 'auth_login_success',
          titleEn: 'Administrator signed in',
          titleAr: 'تم تسجيل دخول المدير بنجاح',
          category: 'security',
          severity: 'info',
          target: `Admin Portal (${requestedUsername})`,
          details: 'Verified bcrypt credential authentication succeeded.',
          actor: {
            name: requestedUsername === 'admin' ? '3Laa Hassan' : requestedUsername,
            username: requestedUsername,
            role: requestedRole as ActivityLogEntry['actor']['role'],
          },
          source: 'server',
        });

        const token = createAdminSessionToken(
          {
            email: `${requestedUsername}@onalaastore.com`,
            role: resolveAdminSessionRole(requestedRole),
            authType: 'password',
          },
          adminSessionSecret
        );
        setAdminSessionCookie(req, res, token);
        res.json({ valid: true, token });
        return;
      } else {
        appendServerActivityLog({
          action: 'auth_login_failed',
          titleEn: 'Failed administrator login attempt',
          titleAr: 'محاولة تسجيل دخول فاشلة للمدير',
          category: 'security',
          severity: 'warning',
          target: `Admin Portal (${requestedUsername})`,
          details: 'Invalid administrator password submitted during authentication check.',
          actor: {
            name: requestedUsername === 'admin' ? '3Laa Hassan' : requestedUsername,
            username: requestedUsername,
            role: requestedRole as ActivityLogEntry['actor']['role'],
          },
          source: 'server',
        });
      }

      res.json({ valid: false });
    } catch {
      res.status(500).json({ valid: false, error: 'Authentication verification failed.' });
    }
  });

  app.post('/api/admin/auth/firebase-session', async (req: Request, res: Response) => {
    try {
      const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      if (!idToken) {
        res.status(400).json({ success: false, error: 'Firebase ID token is required.' });
        return;
      }

      const projectId = resolveFirebaseProjectId();
      const claims = await verifyFirebaseAdminIdToken(idToken, projectId);
      const claimEmail = claims?.email?.toLowerCase();
      const configuredAdminEmail = process.env.VITE_ADMIN_EMAIL?.trim().toLowerCase();
      const isAuthorizedFirebaseAdmin =
        claimEmail === 'optimatech.lb@gmail.com' ||
        claimEmail === 'alaa@onalaastore.com' ||
        claimEmail === 'admin@arnaoutcell.com' ||
        claimEmail === 'admin@onalaastore.com' ||
        (Boolean(configuredAdminEmail) && claimEmail === configuredAdminEmail);

      if (!claims || !isAuthorizedFirebaseAdmin) {
        res.status(403).json({ success: false, error: 'Unauthorized Firebase administrator account.' });
        return;
      }

      const token = createAdminSessionToken(
        {
          email: claims.email!,
          role: 'super_admin',
          authType: 'firebase',
        },
        adminSessionSecret
      );
      setAdminSessionCookie(req, res, token);
      res.json({
        success: true,
        token,
        email: claims.email,
        role: 'super_admin',
        ...(claimEmail === 'alaa@onalaastore.com' || (Boolean(configuredAdminEmail) && claimEmail === configuredAdminEmail)
          ? {
              user: {
                id: claims.sub || 'admin-alaa',
                username: 'Alaa',
                name: 'Alaa',
                email: claims.email,
                role: 'super_admin',
                permissions: ['full_stock', 'full_admin'],
              },
            }
          : claimEmail === 'admin@arnaoutcell.com' || claimEmail === 'admin@onalaastore.com'
          ? {
              user: {
                id: claims.sub || 'u-1',
                username: 'admin',
                name: '3Laa Hassan',
                email: claims.email,
                role: 'super_admin',
                permissions: ['full_stock', 'full_admin'],
              },
            }
          : {}),
      });
    } catch {
      res.status(500).json({ success: false, error: 'Failed to verify Firebase admin session.' });
    }
  });

  app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
    clearAdminSessionCookie(req, res);
    res.json({ success: true });
  });

  app.post('/api/admin/auth/change-password', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';
      const actorMeta = req.body?.actor as Partial<ActivityLogEntry['actor']> | undefined;
      const session = (req as Request & { adminSession?: AdminSessionPayload }).adminSession;

      const sessionEmail = session?.email?.toLowerCase() || '';
      const actorUsername = typeof actorMeta?.username === 'string' ? actorMeta.username.trim().toLowerCase() : '';
      const targetUserRegistryKey =
        actorUsername === 'alaa' || sessionEmail === 'alaa@onalaastore.com'
          ? 'alaa'
          : 'admin';

      const result = await rotateServerAdminUserPassword({
        username: targetUserRegistryKey,
        currentPassword,
        newPassword,
        confirmPassword,
        usersFilePath: ADMIN_USERS_FILE,
        envAlaaPassword: process.env.ADMIN_ALAA_PASSWORD,
      });

      if (result.success && targetUserRegistryKey === 'admin' && result.passwordHash) {
        writeCredentialRecord(ADMIN_CREDENTIALS_FILE, {
          algorithm: 'bcrypt',
          rounds: BCRYPT_SALT_ROUNDS,
          passwordHash: result.passwordHash,
          source: 'user',
          updatedAt: new Date().toISOString(),
        });
      }

      if (result.success) {
        appendServerActivityLog({
          action: 'password_changed',
          titleEn: 'Administrator password updated',
          titleAr: 'تم تغيير كلمة مرور المدير',
          category: 'security',
          severity: 'critical',
          target: `Administrator Account (${actorMeta?.username || targetUserRegistryKey || 'admin'})`,
          details: 'Administrator credential rotated via Settings → Security and re-hashed with bcrypt (12 rounds).',
          actor: {
            name: actorMeta?.name || (targetUserRegistryKey === 'alaa' ? 'Alaa' : '3Laa Hassan'),
            username: actorMeta?.username || (targetUserRegistryKey === 'alaa' ? 'Alaa' : 'admin'),
            role: actorMeta?.role || 'super_admin',
            ...(actorMeta?.email ? { email: actorMeta.email } : {}),
          },
          source: 'server',
        });

        const token = createAdminSessionToken(
          {
            email:
              actorMeta?.email ||
              (targetUserRegistryKey === 'alaa'
                ? 'alaa@onalaastore.com'
                : `${actorMeta?.username || 'admin'}@onalaastore.com`),
            role: resolveAdminSessionRole(actorMeta?.role),
            authType: 'password',
          },
          adminSessionSecret
        );
        setAdminSessionCookie(req, res, token);
        res.status(200).json({ ...result, token });
        return;
      } else {
        appendServerActivityLog({
          action: 'password_change_failed',
          titleEn: 'Failed password update attempt',
          titleAr: 'فشل محاولة تحديث كلمة مرور المدير',
          category: 'security',
          severity: 'warning',
          target: `Administrator Account (${actorMeta?.username || targetUserRegistryKey || 'admin'})`,
          details: result.messageEn || 'Password update rejected by security validation.',
          actor: {
            name: actorMeta?.name || (targetUserRegistryKey === 'alaa' ? 'Alaa' : '3Laa Hassan'),
            username: actorMeta?.username || (targetUserRegistryKey === 'alaa' ? 'Alaa' : 'admin'),
            role: actorMeta?.role || 'super_admin',
            ...(actorMeta?.email ? { email: actorMeta.email } : {}),
          },
          source: 'server',
        });
      }

      res.status(400).json(result);
    } catch {
      res.status(500).json({
        success: false,
        messageEn: 'Failed to update administrator password.',
        messageAr: 'تعذر تحديث كلمة مرور المدير.',
      });
    }
  });

  app.post('/api/admin/auth/forgot-password', async (req: Request, res: Response) => {
    try {
      const email = normalizeRecoveryEmail(req.body?.email);
      const lang = req.body?.lang === 'ar' ? 'ar' : 'en';
      const appOrigin =
        typeof req.body?.appOrigin === 'string' && /^https?:\/\//i.test(req.body.appOrigin)
          ? req.body.appOrigin
          : undefined;

      if (!email || !isValidRecoveryEmailFormat(email)) {
        res.status(400).json({
          success: false,
          messageEn: 'Please enter a valid administrator email address.',
          messageAr: 'يرجى إدخال عنوان بريد إلكتروني صحيح للمدير.',
        });
        return;
      }

      if (!isAuthorizedRecoveryEmail(email, process.env.ADMIN_RECOVERY_EMAIL)) {
        appendServerActivityLog({
          action: 'password_reset_denied',
          titleEn: 'Password recovery denied for unrecognized email',
          titleAr: 'رفض طلب استعادة كلمة المرور لبريد غير مصرح',
          category: 'security',
          severity: 'warning',
          target: `Recovery Request (${email})`,
          details: 'Password reset requested for an email not matching configured administrator recovery addresses.',
          actor: {
            name: 'Unauthenticated Caller',
            username: email,
            role: 'system',
            email,
          },
          source: 'server',
        });

        res.json({
          success: true,
          deliveryChannel: 'none',
          expiresMinutes: RESET_TOKEN_TTL_MINUTES,
          messageEn:
            'If this email is registered as an administrator recovery address, a one-time reset link has been sent.',
          messageAr:
            'إذا كان هذا البريد مسجلاً كعنوان استعادة للمدير، فقد تم إرسال رابط استعادة صالح لمرة واحدة.',
        });
        return;
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const existingTokens = loadResetTokenStore(ADMIN_RESET_TOKENS_FILE).map((rec) =>
        !rec.usedAt && !rec.invalidatedAt ? { ...rec, invalidatedAt: nowIso } : rec
      );

      const { rawToken, record } = createResetTokenRecord({
        email,
        nowMs,
        ttlMinutes: RESET_TOKEN_TTL_MINUTES,
      });
      saveResetTokenStore(ADMIN_RESET_TOKENS_FILE, [record, ...existingTokens], nowMs);

      const baseUrl = process.env.APP_URL?.trim() || appOrigin || `http://localhost:${SERVER_PORT}`;
      const resetUrl = buildAdminResetUrl(baseUrl, rawToken);
      const emailPayload = buildAdminPasswordResetEmail({
        recipientEmail: email,
        resetUrl,
        rawToken,
        expiresMinutes: RESET_TOKEN_TTL_MINUTES,
        lang,
        storeName: 'ON ALAA STORE',
      });

      const resendKey = process.env.RESEND_API_KEY?.trim();
      const fromEmail =
        process.env.RESEND_FROM_EMAIL?.trim() || 'ON ALAA STORE <alerts@onalaastore.com>';

      if (resendKey) {
        const sendResult = await sendResendPasswordResetEmail({
          apiKey: resendKey,
          from: fromEmail,
          to: email,
          subject: emailPayload.subject,
          html: emailPayload.html,
          text: emailPayload.text,
        });

        if (!sendResult.ok) {
          appendServerActivityLog({
            action: 'password_reset_failed',
            titleEn: 'Resend password recovery delivery failed',
            titleAr: 'فشل إرسال بريد استعادة كلمة المرور عبر Resend',
            category: 'security',
            severity: 'critical',
            target: `Administrator Account (${email})`,
            details: sendResult.error || 'Resend API rejected recovery email dispatch.',
            actor: {
              name: '3Laa Hassan',
              username: 'admin',
              role: 'super_admin',
              email,
            },
            source: 'server',
          });

          res.status(502).json({
            success: false,
            messageEn:
              sendResult.error ||
              'Failed to send password recovery email via Resend. Check RESEND_API_KEY and sender domain.',
            messageAr:
              'تعذر إرسال بريد استعادة كلمة المرور عبر خدمة Resend. يرجى التحقق من إعدادات الإرسال.',
          });
          return;
        }

        appendServerActivityLog({
          action: 'password_reset_requested',
          titleEn: 'Administrator password recovery email sent via Resend',
          titleAr: 'تم إرسال رابط استعادة كلمة مرور المدير عبر Resend',
          category: 'security',
          severity: 'warning',
          target: `Administrator Account (${email})`,
          details: `Single-use SHA-256 recovery token issued (${RESET_TOKEN_TTL_MINUTES}m TTL) and dispatched via Resend${sendResult.emailId ? ` (ID: ${sendResult.emailId})` : ''}.`,
          actor: {
            name: '3Laa Hassan',
            username: 'admin',
            role: 'super_admin',
            email,
          },
          source: 'server',
        });

        res.json({
          success: true,
          deliveryChannel: 'resend',
          expiresMinutes: RESET_TOKEN_TTL_MINUTES,
          messageEn:
            'A one-time password reset link has been sent to your administrator inbox via Resend. Check your email or enter the recovery token below.',
          messageAr:
            'تم إرسال رابط إعادة تعيين كلمة المرور الصالح لمرة واحدة إلى بريدك عبر Resend. تحقق من بريدك أو أدخل رمز الاستعادة أدناه.',
        });
        return;
      }

      // Local sandbox outbox staging when RESEND_API_KEY is not configured
      try {
        const existingOutbox = fs.existsSync(ADMIN_EMAIL_OUTBOX_FILE)
          ? (JSON.parse(fs.readFileSync(ADMIN_EMAIL_OUTBOX_FILE, 'utf-8')) as unknown[])
          : [];
        const nextOutbox = [
          {
            id: record.id,
            to: email,
            from: fromEmail,
            subject: emailPayload.subject,
            text: emailPayload.text,
            createdAt: nowIso,
            expiresAt: record.expiresAt,
            channel: 'local_outbox',
          },
          ...(Array.isArray(existingOutbox) ? existingOutbox : []),
        ].slice(0, 25);
        fs.writeFileSync(ADMIN_EMAIL_OUTBOX_FILE, JSON.stringify(nextOutbox, null, 2), 'utf-8');
      } catch {
        // Non-fatal outbox file error
      }

      appendServerActivityLog({
        action: 'password_reset_requested',
        titleEn: 'Administrator recovery token issued (Resend key unconfigured)',
        titleAr: 'تم إصدار رمز استعادة كلمة المرور (بانتظار تفعيل مفتاح Resend)',
        category: 'security',
        severity: 'warning',
        target: `Administrator Account (${email})`,
        details: `Single-use SHA-256 recovery token generated (${RESET_TOKEN_TTL_MINUTES}m TTL) and staged in local server outbox because RESEND_API_KEY is unset.`,
        actor: {
          name: '3Laa Hassan',
          username: 'admin',
          role: 'super_admin',
          email,
        },
        source: 'server',
      });

      res.json({
        success: true,
        deliveryChannel: 'local_outbox',
        expiresMinutes: RESET_TOKEN_TTL_MINUTES,
        messageEn:
          'One-time recovery token generated cleanly. Note: RESEND_API_KEY is not set in server environment secrets, so the email payload was staged in the server outbox log.',
        messageAr:
          'تم إنشاء رمز الاستعادة المؤقت بنجاح. ملاحظة: لم يتم ضبط مفتاح RESEND_API_KEY في متغيرات الخادم، لذا تم حفظ رسالة البريد في سجل الإرسال المحلي.',
      });
    } catch {
      res.status(500).json({
        success: false,
        messageEn: 'Failed to initiate administrator password recovery.',
        messageAr: 'تعذر بدء عملية استعادة كلمة مرور المدير.',
      });
    }
  });

  app.post('/api/admin/auth/reset-password/verify-token', (req: Request, res: Response) => {
    try {
      const token = typeof req.body?.token === 'string' ? req.body.token : '';
      const records = loadResetTokenStore(ADMIN_RESET_TOKENS_FILE);
      const validation = validateResetTokenRecord(records, token);
      res.json({
        valid: validation.valid,
        reason: validation.reason,
        expiresAt: validation.record?.expiresAt,
      });
    } catch {
      res.status(500).json({ valid: false, reason: 'server_error' });
    }
  });

  app.post('/api/admin/auth/reset-password', async (req: Request, res: Response) => {
    try {
      const token = typeof req.body?.token === 'string' ? req.body.token : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      const confirmPassword =
        typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

      const result = await consumeResetTokenAndRotatePassword({
        rawToken: token,
        newPassword,
        confirmPassword,
        tokenFilePath: ADMIN_RESET_TOKENS_FILE,
        credentialsFilePath: ADMIN_CREDENTIALS_FILE,
        usersFilePath: ADMIN_USERS_FILE,
      });

      if (result.success) {
        appendServerActivityLog({
          action: 'password_reset_completed',
          titleEn: 'Administrator password reset completed via recovery token',
          titleAr: 'تمت إعادة تعيين كلمة مرور المدير باستخدام رمز الاستعادة',
          category: 'security',
          severity: 'critical',
          target: `Administrator Account (${result.email || 'admin'})`,
          details: 'One-time recovery token verified and consumed; administrator credential re-hashed with bcrypt (12 rounds).',
          actor: {
            name: '3Laa Hassan',
            username: 'admin',
            role: 'super_admin',
            email: result.email || 'optimatech.lb@gmail.com',
          },
          source: 'server',
        });
      } else {
        appendServerActivityLog({
          action: 'password_reset_failed',
          titleEn: 'Failed password reset token submission',
          titleAr: 'فشل محاولة إعادة تعيين كلمة المرور برمز الاستعادة',
          category: 'security',
          severity: 'warning',
          target: 'Administrator Recovery Token',
          details: result.messageEn,
          actor: {
            name: '3Laa Hassan',
            username: 'admin',
            role: 'super_admin',
          },
          source: 'server',
        });
      }

      res.status(result.success ? 200 : 400).json(result);
    } catch {
      res.status(500).json({
        success: false,
        messageEn: 'Failed to reset administrator password.',
        messageAr: 'تعذر إعادة تعيين كلمة مرور المدير.',
      });
    }
  });

  // =========================================================================
  // 0A. ADMIN SECURITY & SENSITIVE CHANGE ACTIVITY LOG ROUTES
  // =========================================================================
  app.get('/api/admin/activity-logs', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const limitParam = Math.min(MAX_SERVER_ACTIVITY_LOGS, Math.max(1, parseInt(String(req.query?.limit || '500'), 10) || 500));
      const search = typeof req.query?.search === 'string' ? req.query.search : '';
      const category = typeof req.query?.category === 'string' ? (req.query.category as ActivityLogEntry['category'] | 'all') : 'all';
      const severity = typeof req.query?.severity === 'string' ? (req.query.severity as ActivityLogEntry['severity'] | 'all') : 'all';

      const filtered = filterActivityLogs(adminActivityLogs, { search, category, severity }).slice(0, limitParam);
      res.json({
        success: true,
        total: adminActivityLogs.length,
        logs: filtered,
      });
    } catch {
      res.status(500).json({ success: false, logs: [], error: 'Failed to load admin activity logs.' });
    }
  });

  app.post('/api/admin/activity-logs', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Partial<CreateActivityLogInput>;
      if (!body.action && !body.titleEn) {
        res.status(400).json({ success: false, error: 'action or titleEn is required.' });
        return;
      }

      const saved = appendServerActivityLog({
        id: typeof body.id === 'string' ? body.id : undefined,
        action: String(body.action || 'admin_event'),
        titleEn: String(body.titleEn || body.action || 'Admin Event'),
        titleAr: typeof body.titleAr === 'string' ? body.titleAr : undefined,
        category: body.category || 'security',
        severity: body.severity || 'info',
        target: typeof body.target === 'string' ? body.target : undefined,
        details: typeof body.details === 'string' ? body.details : undefined,
        actor: body.actor,
        source: body.source || 'client',
        timestamp: typeof body.timestamp === 'string' ? body.timestamp : undefined,
      });

      res.status(201).json({ success: true, entry: saved });
    } catch {
      res.status(500).json({ success: false, error: 'Failed to record admin activity log.' });
    }
  });

  // =========================================================================
  // 0B. OUT-OF-STOCK RESTOCK NOTIFICATION ROUTES
  // =========================================================================
  app.post('/api/notifications/subscribe', (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<StockNotificationRecord>;
      const productId = typeof body?.productId === 'string' ? body.productId.trim() : '';
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      const productName = typeof body?.productName === 'string' ? body.productName.trim() : '';

      if (!productId || !email || !productName) {
        res.status(400).json({ success: false, error: 'productId, productName, and email are required.' });
        return;
      }

      const id =
        typeof body?.id === 'string' && body.id.trim()
          ? body.id.trim()
          : buildStockNotificationDocId(productId, email);

      const record: StockNotificationRecord = {
        id,
        productId,
        productName: productName.slice(0, 255),
        productNameAr: typeof body?.productNameAr === 'string' ? body.productNameAr.slice(0, 255) : undefined,
        productBrand: typeof body?.productBrand === 'string' ? body.productBrand.slice(0, 64) : undefined,
        productPrice: Number.isFinite(Number(body?.productPrice)) ? Number(body.productPrice) : 0,
        productImage: typeof body?.productImage === 'string' ? body.productImage.slice(0, 1024) : undefined,
        email: email.slice(0, 128),
        lang: body?.lang === 'ar' ? 'ar' : 'en',
        status: 'pending',
        createdAt: typeof body?.createdAt === 'string' ? body.createdAt : new Date().toISOString(),
      };

      const existingIdx = restockStore.subscriptions.findIndex((s) => s.id === record.id);
      if (existingIdx >= 0) {
        restockStore.subscriptions[existingIdx] = record;
      } else {
        restockStore.subscriptions.unshift(record);
      }
      saveRestockStore(restockStore);

      res.json({ success: true, subscription: record });
    } catch {
      res.status(500).json({ success: false, error: 'Failed to save stock notification request.' });
    }
  });

  app.get('/api/notifications/list', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({
      success: true,
      subscriptions: restockStore.subscriptions,
      logs: restockStore.logs,
    });
  });

  app.post('/api/notifications/restock', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const { productId, productName, productNameAr, productPrice, storeUrl, extraSubscribers } = req.body || {};
      if (typeof productId !== 'string' || !productId.trim()) {
        res.status(400).json({ success: false, dispatchedCount: 0, emails: [], error: 'productId is required' });
        return;
      }

      // Merge any extra pending subscribers passed from Firestore client query
      if (Array.isArray(extraSubscribers)) {
        for (const candidate of extraSubscribers) {
          if (candidate?.id && candidate?.email && candidate?.productId === productId) {
            const exists = restockStore.subscriptions.some((s) => s.id === candidate.id);
            if (!exists) {
              restockStore.subscriptions.unshift({
                id: String(candidate.id),
                productId: String(candidate.productId),
                productName: String(candidate.productName || productName || 'Product'),
                productNameAr: candidate.productNameAr ? String(candidate.productNameAr) : undefined,
                productBrand: candidate.productBrand ? String(candidate.productBrand) : undefined,
                productPrice: Number(candidate.productPrice) || Number(productPrice) || 0,
                email: String(candidate.email).trim().toLowerCase(),
                lang: candidate.lang === 'ar' ? 'ar' : 'en',
                status: 'pending',
                createdAt: String(candidate.createdAt || new Date().toISOString()),
              });
            }
          }
        }
      }

      const pendingForProduct = restockStore.subscriptions.filter(
        (s) => s.productId === productId && s.status === 'pending'
      );

      if (pendingForProduct.length === 0) {
        res.json({ success: true, dispatchedCount: 0, emails: [] });
        return;
      }

      const notifiedAt = new Date().toISOString();
      const resendKey = process.env.RESEND_API_KEY?.trim();
      const webhookUrl = process.env.RESTOCK_WEBHOOK_URL?.trim();
      const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'ON ALAA STORE <alerts@onalaastore.com>';

      let channel: ServerRestockDispatchLog['channel'] = 'automated_queue';
      let subjectSample = '';

      const emailPayloads = pendingForProduct.map((sub) => {
        const rendered = buildRestockNotificationEmail({
          productName: String(productName || sub.productName),
          productNameAr: String(productNameAr || sub.productNameAr || ''),
          productPrice: Number(productPrice) || sub.productPrice || 0,
          lang: sub.lang,
          storeUrl: typeof storeUrl === 'string' ? storeUrl : process.env.APP_URL,
        });
        if (!subjectSample) subjectSample = rendered.subject;
        return { sub, rendered };
      });

      if (resendKey) {
        channel = 'resend';
        for (const item of emailPayloads) {
          try {
            await fetch('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${resendKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                from: fromEmail,
                to: [item.sub.email],
                subject: item.rendered.subject,
                html: item.rendered.html,
                text: item.rendered.text,
              }),
            });
          } catch (err) {
            console.warn('Resend restock email attempt warning:', err);
          }
        }
      } else if (webhookUrl) {
        channel = 'webhook';
        try {
          await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event: 'product_restocked',
              productId,
              productName: productName || pendingForProduct[0].productName,
              productPrice,
              recipients: emailPayloads.map((p) => ({
                email: p.sub.email,
                lang: p.sub.lang,
                subject: p.rendered.subject,
                text: p.rendered.text,
                html: p.rendered.html,
              })),
              dispatchedAt: notifiedAt,
            }),
          });
        } catch (err) {
          console.warn('Restock webhook dispatch warning:', err);
        }
      }

      const recipientEmails = pendingForProduct.map((s) => s.email);
      const pendingIds = new Set(pendingForProduct.map((s) => s.id));
      restockStore.subscriptions = restockStore.subscriptions.map((s) =>
        pendingIds.has(s.id) ? { ...s, status: 'notified', notifiedAt } : s
      );

      const logEntry: ServerRestockDispatchLog = {
        id: `restock-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        productId,
        productName: String(productName || pendingForProduct[0].productName),
        recipientCount: recipientEmails.length,
        emails: recipientEmails,
        channel,
        subjectSample,
        dispatchedAt: notifiedAt,
      };
      restockStore.logs.unshift(logEntry);
      saveRestockStore(restockStore);

      res.json({
        success: true,
        dispatchedCount: recipientEmails.length,
        emails: recipientEmails,
        channel,
        log: logEntry,
      });
    } catch {
      res.status(500).json({ success: false, dispatchedCount: 0, emails: [], error: 'Failed to dispatch restock alerts.' });
    }
  });

  // =========================================================================
  // 0C. TWILIO ORDER-STATUS SMS NOTIFICATION ROUTES
  // =========================================================================
  app.get('/api/sms/twilio/status', (_req: Request, res: Response) => {
    const summary = getTwilioPublicConfigSummary(readTwilioConfigFromEnv(process.env));
    res.json({ success: true, ...summary });
  });

  app.get('/api/sms/order-status/public-state/:orderId', (req: Request, res: Response) => {
    const orderId = sanitizeOrderIdForSms(req.params.orderId);
    if (!orderId) {
      res.status(400).json({ success: false, error: 'Invalid order ID format.' });
      return;
    }

    const activeSubs = twilioSmsStore.subscriptions
      .filter((s) => s.orderId === orderId && s.active)
      .map((s) => ({
        id: s.id,
        orderId: s.orderId,
        phoneMasked: s.phoneMasked,
        lang: s.lang,
        active: s.active,
        lastStatusNotified: s.lastStatusNotified,
        updatedAt: s.updatedAt,
      }));

    const logs = twilioSmsStore.logs.filter((l) => l.orderId === orderId).slice(0, 10);
    const config = getTwilioPublicConfigSummary(readTwilioConfigFromEnv(process.env));

    res.json({
      success: true,
      orderId,
      twilio: config,
      subscriptions: activeSubs,
      logs,
    });
  });

  app.post('/api/sms/order-status/subscribe', async (req: Request, res: Response) => {
    if (!checkSmsIpRateLimit(req.ip || '')) {
      res.status(429).json({
        success: false,
        error: 'Too many SMS alert requests. Please wait a few minutes and try again.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const orderId = sanitizeOrderIdForSms(body?.orderId);
    const phoneE164 = normalizePhoneToE164(body?.phone);
    const currentStatus = sanitizeOrderStatusForSms(body?.currentStatus) || 'new';
    const lang: 'en' | 'ar' = body?.lang === 'ar' ? 'ar' : 'en';

    if (!orderId) {
      res.status(400).json({ success: false, error: 'Please provide a valid Order ID.' });
      return;
    }
    if (!phoneE164) {
      res.status(400).json({
        success: false,
        error: 'Please enter a valid Lebanese or international mobile number.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const subId = `sub-${orderId}-${phoneE164.replace(/\D/g, '')}`;
    const phoneMasked = maskPhoneNumberForDisplay(phoneE164);

    const record: TwilioSmsSubscriptionRecord = {
      id: subId,
      orderId,
      phoneE164,
      phoneMasked,
      lang,
      active: true,
      lastStatusNotified: currentStatus,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const existingIdx = twilioSmsStore.subscriptions.findIndex((s) => s.id === subId);
    if (existingIdx >= 0) {
      record.createdAt = twilioSmsStore.subscriptions[existingIdx].createdAt;
      twilioSmsStore.subscriptions[existingIdx] = record;
    } else {
      twilioSmsStore.subscriptions.unshift(record);
    }
    saveTwilioSmsStore(twilioSmsStore);

    const cooldownKey = buildSmsCooldownKey(orderId, currentStatus, phoneE164);
    const lastSentAt = smsCooldownMap.get(cooldownKey) || 0;
    let dispatch: TwilioSmsDispatchRecord | null = null;

    if (Date.now() - lastSentAt >= SMS_COOLDOWN_MS) {
      smsCooldownMap.set(cooldownKey, Date.now());
      dispatch = await dispatchOrderStatusTwilioSms({
        orderId,
        status: currentStatus,
        phoneE164,
        lang,
        triggerSource: 'subscribe',
      });
    }

    const config = getTwilioPublicConfigSummary(readTwilioConfigFromEnv(process.env));
    res.json({
      success: true,
      twilio: config,
      subscription: {
        id: record.id,
        orderId: record.orderId,
        phoneMasked: record.phoneMasked,
        lang: record.lang,
        active: record.active,
        lastStatusNotified: record.lastStatusNotified,
        updatedAt: record.updatedAt,
      },
      dispatch,
      cooldownSkipped: dispatch === null,
    });
  });

  app.post('/api/sms/order-status/unsubscribe', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const orderId = sanitizeOrderIdForSms(body?.orderId);
    const subId = typeof body?.subscriptionId === 'string' ? body.subscriptionId.trim() : '';

    if (!orderId) {
      res.status(400).json({ success: false, error: 'Valid orderId is required.' });
      return;
    }

    let updated = 0;
    twilioSmsStore.subscriptions = twilioSmsStore.subscriptions.map((s) => {
      if (s.orderId === orderId && s.active && (!subId || s.id === subId)) {
        updated += 1;
        return { ...s, active: false, updatedAt: new Date().toISOString() };
      }
      return s;
    });

    if (updated > 0) {
      saveTwilioSmsStore(twilioSmsStore);
    }

    res.json({ success: true, removedCount: updated });
  });

  app.post('/api/sms/order-status/trigger', async (req: Request, res: Response) => {
    if (!checkSmsIpRateLimit(req.ip || '')) {
      res.status(429).json({
        success: false,
        error: 'Too many SMS triggers. Please wait a moment before trying again.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const orderId = sanitizeOrderIdForSms(body?.orderId);
    const status = sanitizeOrderStatusForSms(body?.status);
    const lang: 'en' | 'ar' = body?.lang === 'ar' ? 'ar' : 'en';
    const explicitPhone = normalizePhoneToE164(body?.phone);

    if (!orderId || !status) {
      res.status(400).json({
        success: false,
        error: 'Valid orderId and order status are required.',
      });
      return;
    }

    // Use explicit validated phone if provided, otherwise notify active subscribers for this order
    const targetSubscriptions = explicitPhone
      ? [
          {
            id: `direct-${orderId}`,
            orderId,
            phoneE164: explicitPhone,
            lang,
          },
        ]
      : twilioSmsStore.subscriptions
          .filter((s) => s.orderId === orderId && s.active)
          .map((s) => ({
            id: s.id,
            orderId: s.orderId,
            phoneE164: s.phoneE164,
            lang: body?.lang === 'ar' || body?.lang === 'en' ? lang : s.lang,
          }));

    if (targetSubscriptions.length === 0) {
      if (body?.notifySubscribedOnly === true) {
        res.json({
          success: true,
          twilio: getTwilioPublicConfigSummary(readTwilioConfigFromEnv(process.env)),
          dispatched: [],
          skippedNoSubscribers: true,
        });
        return;
      }
      res.status(400).json({
        success: false,
        error: 'No active SMS recipient found. Subscribe a phone number first.',
      });
      return;
    }

    const dispatched: TwilioSmsDispatchRecord[] = [];
    let skippedCooldown = 0;

    for (const target of targetSubscriptions.slice(0, 5)) {
      const cooldownKey = buildSmsCooldownKey(orderId, status, target.phoneE164);
      const lastSentAt = smsCooldownMap.get(cooldownKey) || 0;
      if (Date.now() - lastSentAt < SMS_COOLDOWN_MS) {
        skippedCooldown += 1;
        continue;
      }
      smsCooldownMap.set(cooldownKey, Date.now());
      const rec = await dispatchOrderStatusTwilioSms({
        orderId,
        status,
        phoneE164: target.phoneE164,
        lang: target.lang,
        triggerSource: 'manual_trigger',
      });
      dispatched.push(rec);

      const subIdx = twilioSmsStore.subscriptions.findIndex((s) => s.id === target.id);
      if (subIdx >= 0) {
        twilioSmsStore.subscriptions[subIdx] = {
          ...twilioSmsStore.subscriptions[subIdx],
          lastStatusNotified: status,
          updatedAt: new Date().toISOString(),
        };
      }
    }

    if (dispatched.length > 0) {
      saveTwilioSmsStore(twilioSmsStore);
    }

    if (dispatched.length === 0 && skippedCooldown > 0) {
      res.status(429).json({
        success: false,
        cooldownActive: true,
        error: 'An SMS for this status was just sent. Please wait 60 seconds before sending again.',
      });
      return;
    }

    res.json({
      success: true,
      twilio: getTwilioPublicConfigSummary(readTwilioConfigFromEnv(process.env)),
      dispatched,
      skippedCooldown,
    });
  });

  app.get('/api/sms/order-status/logs', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({
      success: true,
      twilio: getTwilioPublicConfigSummary(readTwilioConfigFromEnv(process.env)),
      subscriptionCount: twilioSmsStore.subscriptions.filter((s) => s.active).length,
      logs: twilioSmsStore.logs.slice(0, 100),
    });
  });

  // =========================================================================
  // 1. PUBLIC MEDIA SERVING ROUTE (For Meta Graph API Image Ingestion)
  // =========================================================================
  app.get('/api/social/media/:id', (req: Request, res: Response) => {
    const mediaId = req.params.id.replace(/\.[^/.]+$/, ''); // remove extension
    const media = mediaRegistry.get(mediaId);

    if (!media) {
      res.status(404).send('Image asset not found or expired.');
      return;
    }

    res.setHeader('Content-Type', media.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(media.buffer);
  });

  // =========================================================================
  // 2. SOCIAL ACCOUNTS MANAGEMENT (Safe public representation, NO SECRETS EXPOSED)
  // =========================================================================
  app.get('/api/social/accounts', requireAdminAuth, (_req: Request, res: Response) => {
    const safeAccounts = Array.from(secureAccounts.values()).map((acc) => ({
      id: `acc-${acc.platform}`,
      platform: acc.platform,
      displayName: acc.displayName,
      accountHandle: acc.accountHandle,
      isConnected: acc.isConnected,
      directPublishSupported: acc.directPublishSupported,
      directPublishEnabled: acc.directPublishEnabled,
      hasToken: Boolean(acc.pageAccessToken || acc.telegramBotToken || acc.twitterAccessToken),
      pageId: acc.pageId,
      pageName: acc.pageName || acc.accountHandle,
      instagramAccountId: acc.instagramAccountId,
      telegramChannelId: acc.telegramChannelId,
      lastSyncedAt: acc.lastSyncedAt,
      lastVerifiedAt: acc.lastVerifiedAt,
      permissions: acc.permissions || [],
    }));

    res.json({ success: true, accounts: safeAccounts });
  });

  // Connect or update credentials securely
  app.post('/api/social/accounts/save', requireAdminAuth, (req: Request, res: Response) => {
    const {
      platform,
      displayName,
      accountHandle,
      pageId,
      pageName,
      pageAccessToken,
      instagramAccountId,
      telegramBotToken,
      telegramChannelId,
      twitterApiKey,
      twitterApiSecret,
      twitterAccessToken,
      twitterAccessSecret,
      directPublishEnabled,
    } = req.body;

    if (!platform) {
      res.status(400).json({ success: false, error: 'Platform is required' });
      return;
    }

    const existing: SecureSocialAccount = secureAccounts.get(platform) || {
      platform,
      displayName: displayName || platform,
      accountHandle: accountHandle || '',
      isConnected: false,
      directPublishSupported: true,
      directPublishEnabled: true,
    };

    const updated: SecureSocialAccount = {
      ...existing,
      displayName: displayName || existing.displayName,
      accountHandle: accountHandle !== undefined ? accountHandle : existing.accountHandle,
      directPublishEnabled: directPublishEnabled !== undefined ? directPublishEnabled : existing.directPublishEnabled,
      lastSyncedAt: new Date().toISOString(),
    };

    if (pageId !== undefined) updated.pageId = pageId;
    if (pageName !== undefined) updated.pageName = pageName;
    if (pageAccessToken && !pageAccessToken.includes('••••')) updated.pageAccessToken = pageAccessToken;
    if (instagramAccountId !== undefined) updated.instagramAccountId = instagramAccountId;
    if (telegramBotToken && !telegramBotToken.includes('••••')) updated.telegramBotToken = telegramBotToken;
    if (telegramChannelId !== undefined) updated.telegramChannelId = telegramChannelId;
    if (twitterApiKey && !twitterApiKey.includes('••••')) updated.twitterApiKey = twitterApiKey;
    if (twitterApiSecret && !twitterApiSecret.includes('••••')) updated.twitterApiSecret = twitterApiSecret;
    if (twitterAccessToken && !twitterAccessToken.includes('••••')) updated.twitterAccessToken = twitterAccessToken;
    if (twitterAccessSecret && !twitterAccessSecret.includes('••••')) updated.twitterAccessSecret = twitterAccessSecret;

    // Check connectivity flag
    if (platform === 'facebook') {
      updated.isConnected = Boolean(updated.pageAccessToken && updated.pageId);
    } else if (platform === 'instagram') {
      updated.isConnected = Boolean(updated.pageAccessToken && updated.instagramAccountId);
    } else if (platform === 'telegram') {
      updated.isConnected = Boolean(updated.telegramBotToken && updated.telegramChannelId);
    } else {
      updated.isConnected = true;
    }

    secureAccounts.set(platform, updated);
    saveSecureAccounts(secureAccounts);

    res.json({
      success: true,
      message: `Account settings for ${updated.displayName} saved securely.`,
    });
  });

  // Verify connection with live Meta Graph API or Telegram API ping
  app.post('/api/social/accounts/verify', requireAdminAuth, async (req: Request, res: Response) => {
    const { platform } = req.body;
    const account = secureAccounts.get(platform);

    if (!account) {
      res.status(404).json({ success: false, error: 'Account not found' });
      return;
    }

    try {
      if (platform === 'facebook') {
        const token = account.pageAccessToken;
        const pageId = account.pageId;

        if (!token) {
          res.json({
            success: false,
            error: 'No Page Access Token configured. Please paste a valid token from Meta Developer Portal.',
          });
          return;
        }

        // Call Meta Graph API to verify token and retrieve page info
        const targetUrl = pageId
          ? `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=name,id,tasks,instagram_business_account&access_token=${encodeURIComponent(token)}`
          : `https://graph.facebook.com/v21.0/me?fields=name,id&access_token=${encodeURIComponent(token)}`;

        const fbRes = await fetch(targetUrl);
        const fbData = await fbRes.json();

        if (fbData.error) {
          res.json({
            success: false,
            error: `Meta Graph API Error (${fbData.error.code}): ${fbData.error.message}`,
            details: fbData.error,
          });
          return;
        }

        account.isConnected = true;
        account.pageName = fbData.name;
        account.pageId = fbData.id;
        account.lastVerifiedAt = new Date().toISOString();
        if (fbData.instagram_business_account?.id) {
          account.instagramAccountId = fbData.instagram_business_account.id;
          // Also link instagram account config
          const igAcc = secureAccounts.get('instagram');
          if (igAcc) {
            igAcc.instagramAccountId = fbData.instagram_business_account.id;
            igAcc.pageAccessToken = token;
            igAcc.isConnected = true;
            igAcc.lastVerifiedAt = new Date().toISOString();
          }
        }
        saveSecureAccounts(secureAccounts);

        res.json({
          success: true,
          message: `Connected to Facebook Page "${fbData.name}" (ID: ${fbData.id})`,
          data: fbData,
        });
        return;
      }

      if (platform === 'instagram') {
        const token = account.pageAccessToken || secureAccounts.get('facebook')?.pageAccessToken;
        const igId = account.instagramAccountId;

        if (!token || !igId) {
          res.json({
            success: false,
            error: 'Instagram requires both a Page Access Token and an Instagram Business Account ID.',
          });
          return;
        }

        const igUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(igId)}?fields=name,username,profile_picture_url&access_token=${encodeURIComponent(token)}`;
        const igRes = await fetch(igUrl);
        const igData = await igRes.json();

        if (igData.error) {
          res.json({
            success: false,
            error: `Instagram Graph API Error (${igData.error.code}): ${igData.error.message}`,
            details: igData.error,
          });
          return;
        }

        account.isConnected = true;
        account.accountHandle = `@${igData.username || igData.name}`;
        account.lastVerifiedAt = new Date().toISOString();
        saveSecureAccounts(secureAccounts);

        res.json({
          success: true,
          message: `Connected to Instagram Professional Account @${igData.username || igData.name}`,
          data: igData,
        });
        return;
      }

      if (platform === 'telegram') {
        const botToken = account.telegramBotToken;
        if (!botToken) {
          res.json({ success: false, error: 'Telegram Bot Token not configured' });
          return;
        }

        const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
        const tgData = await tgRes.json();

        if (!tgData.ok) {
          res.json({ success: false, error: tgData.description || 'Invalid Telegram Bot Token' });
          return;
        }

        account.isConnected = true;
        account.lastVerifiedAt = new Date().toISOString();
        saveSecureAccounts(secureAccounts);

        res.json({
          success: true,
          message: `Connected to Telegram Bot @${tgData.result.username}`,
          data: tgData.result,
        });
        return;
      }

      res.json({ success: true, message: `Platform ${platform} verified.` });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Verification failed',
      });
    }
  });

  // Disconnect account
  app.post('/api/social/accounts/disconnect', requireAdminAuth, (req: Request, res: Response) => {
    const { platform } = req.body;
    const account = secureAccounts.get(platform);
    if (account) {
      account.isConnected = false;
      account.pageAccessToken = '';
      account.telegramBotToken = '';
      account.twitterAccessToken = '';
      saveSecureAccounts(secureAccounts);
    }
    res.json({ success: true, message: `Disconnected ${platform}.` });
  });

  // Dedicated Instagram Status Endpoint for ON ALAA STORE
  app.get('/api/social/instagram-status', requireAdminAuth, (_req: Request, res: Response) => {
    const igAcc = secureAccounts.get('instagram');
    const fbAcc = secureAccounts.get('facebook');
    const token = igAcc?.pageAccessToken || fbAcc?.pageAccessToken;
    const igUserId = igAcc?.instagramAccountId;

    res.json({
      success: true,
      account: igAcc?.accountHandle || '@onalaastore.lb',
      targetUrl: 'https://www.instagram.com/onalaastore.lb/',
      displayName: igAcc?.displayName || 'Instagram Business – ON ALAA STORE',
      isConnected: Boolean(igAcc?.isConnected && token && igUserId),
      hasToken: Boolean(token),
      hasAccountId: Boolean(igUserId),
      instagramAccountId: igUserId ? `${igUserId.substring(0, 4)}...${igUserId.slice(-4)}` : '',
      lastVerifiedAt: igAcc?.lastVerifiedAt || null,
      directPublishSupported: true,
    });
  });

  // Dedicated Instagram Direct Publishing for ON ALAA STORE
  app.post('/api/social/publish-instagram', requireAdminAuth, async (req: Request, res: Response) => {
    const {
      productId,
      productName,
      caption,
      imageBase64,
      fallbackImageUrl,
    } = req.body;

    const igAcc = secureAccounts.get('instagram');
    const fbAcc = secureAccounts.get('facebook');
    const token = igAcc?.pageAccessToken || fbAcc?.pageAccessToken;
    const igUserId = igAcc?.instagramAccountId;

    if (!token || !igUserId) {
      res.status(400).json({
        success: false,
        needsSetup: true,
        account: '@onalaastore.lb',
        instagramUrl: 'https://www.instagram.com/onalaastore.lb/',
        message: 'Instagram Business credentials for @onalaastore.lb are not configured.',
        errorDetails: 'Requires Meta Page Access Token with instagram_content_publish permission and Instagram Business Account ID. Configure in Social Media Manager > Accounts & API.',
      });
      return;
    }

    // Process image into public media registry
    let publicImageUrl = fallbackImageUrl || '';
    if (imageBase64 && imageBase64.startsWith('data:image/')) {
      try {
        const matches = imageBase64.match(/^data:([A-Za-z-+/]+);base64,(.+)$/);
        if (matches) {
          const contentType = matches[1];
          const imageBuffer = Buffer.from(matches[2], 'base64');
          const mediaId = `ig-post-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
          mediaRegistry.set(mediaId, {
            id: mediaId,
            buffer: imageBuffer,
            contentType,
            createdAt: Date.now(),
          });
          const host = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
          publicImageUrl = `${host}/api/social/media/${mediaId}.png`;
        }
      } catch (err) {
        console.warn('Could not parse image for Instagram:', err);
      }
    }

    if (!publicImageUrl) {
      res.status(400).json({
        success: false,
        message: 'Instagram Graph API requires a valid image for media container creation.',
        errorDetails: 'Please provide or render a product promotional graphic before publishing.',
      });
      return;
    }

    const safeCaption = typeof caption === 'string' ? caption : '';

    try {
      // Step 1: Create Media Container POST /{ig-user-id}/media
      const containerRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_url: publicImageUrl,
          caption: safeCaption,
          access_token: token,
        }),
      });
      const containerData = await containerRes.json();

      if (containerData.error || !containerData.id) {
        res.status(400).json({
          success: false,
          message: `Meta Instagram API Error: ${containerData.error?.message || 'Failed to create media container'}`,
          errorDetails: containerData.error?.error_user_msg || containerData.error?.message || 'Check token permissions and aspect ratio.',
          metaCode: containerData.error?.code,
          metaSubcode: containerData.error?.error_subcode,
        });
        return;
      }

      const creationId = containerData.id;

      // Poll container status briefly if needed
      let statusCode = 'IN_PROGRESS';
      let attempts = 0;
      while (statusCode === 'IN_PROGRESS' && attempts < 4) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        try {
          const statusRes = await fetch(`https://graph.facebook.com/v21.0/${creationId}?fields=status_code&access_token=${token}`);
          const statusJson = await statusRes.json();
          statusCode = statusJson.status_code || 'FINISHED';
          if (statusCode === 'ERROR') {
            throw new Error(statusJson.status || 'Instagram media container processing failed');
          }
        } catch {
          statusCode = 'FINISHED';
        }
        attempts++;
      }

      // Step 2: Publish Container POST /{ig-user-id}/media_publish
      const publishRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media_publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creation_id: creationId,
          access_token: token,
        }),
      });
      const publishData = await publishRes.json();

      if (publishData.error) {
        res.status(400).json({
          success: false,
          message: `Meta Publish Error: ${publishData.error.message}`,
          errorDetails: publishData.error.error_user_msg || publishData.error.message,
          metaCode: publishData.error.code,
        });
        return;
      }

      // Record to logs
      const logEntry: SocialPublishLog = {
        id: `log-${Date.now()}`,
        postId: publishData.id,
        productId: productId || 'item',
        productName: productName || 'Product',
        platforms: ['instagram'],
        results: {
          instagram: {
            success: true,
            message: 'Published directly to Instagram Business account (@onalaastore.lb)!',
            postId: publishData.id,
            postUrl: 'https://www.instagram.com/onalaastore.lb/',
            timestamp: new Date().toISOString(),
          },
        },
        caption: safeCaption,
        imageUrl: publicImageUrl,
        createdAt: new Date().toISOString(),
      };
      publishLogs.unshift(logEntry);
      savePublishLogs(publishLogs);

      res.json({
        success: true,
        message: 'Successfully published directly to Instagram (@onalaastore.lb)!',
        postId: publishData.id,
        creationId,
        postUrl: 'https://www.instagram.com/onalaastore.lb/',
        account: '@onalaastore.lb',
        publicImageUrl,
      });
    } catch (err) {
      res.status(500).json({
        success: false,
        message: 'Unexpected error during Instagram publication',
        errorDetails: err instanceof Error ? err.message : 'Unknown server error',
      });
    }
  });

  // =========================================================================
  // 3. DIRECT PUBLISHING API VIA OFFICIAL META GRAPH API & TELEGRAM API
  // =========================================================================
  app.post('/api/social/publish-direct', requireAdminAuth, async (req: Request, res: Response) => {
    const {
      postId,
      productId,
      productName,
      platforms,
      caption,
      imageBase64,
      productUrl,
      fallbackImageUrl,
    } = req.body;

    const safeCaption = typeof caption === 'string' ? caption : '';
    const safeProductUrl =
      typeof productUrl === 'string' && productUrl.trim() ? productUrl.trim() : 'https://onalaastore.com';

    if (!Array.isArray(platforms) || platforms.length === 0) {
      res.status(400).json({ success: false, error: 'At least one platform must be selected' });
      return;
    }

    // Register image in public media registry if Base64 provided
    let publicImageUrl = fallbackImageUrl || '';
    let imageBuffer: Buffer | null = null;

    if (imageBase64 && imageBase64.startsWith('data:image/')) {
      try {
        const matches = imageBase64.match(/^data:([A-Za-z-+/]+);base64,(.+)$/);
        if (matches) {
          const contentType = matches[1];
          imageBuffer = Buffer.from(matches[2], 'base64');
          const mediaId = `post-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
          mediaRegistry.set(mediaId, {
            id: mediaId,
            buffer: imageBuffer,
            contentType,
            createdAt: Date.now(),
          });

          // Build public URL (uses APP_URL if in production, or relative/host)
          const host = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
          publicImageUrl = `${host}/api/social/media/${mediaId}.png`;
        }
      } catch (err) {
        console.warn('Could not parse imageBase64 for public URL:', err);
      }
    }

    const results: Record<string, SocialPublishLog['results'][string]> = {};

    for (const platform of platforms) {
      try {
        // -------------------------------------------------------------------
        // FACEBOOK PAGE DIRECT PUBLISHING (Meta Graph API)
        // -------------------------------------------------------------------
        if (platform === 'facebook') {
          const fbAcc = secureAccounts.get('facebook');
          const token = fbAcc?.pageAccessToken;
          const pageId = fbAcc?.pageId;

          if (!token || !pageId) {
            results.facebook = {
              success: false,
              message: 'Facebook Page credentials not configured. Please connect your Facebook Page in Settings.',
              errorDetails: 'Missing pageId or pageAccessToken. Go to Social Media Manager > Accounts to connect.',
              timestamp: new Date().toISOString(),
            };
            continue;
          }

          // Case 1: Post with Photo via Graph API /{page-id}/photos
          if (imageBuffer) {
            const formData = new FormData();
            formData.append('access_token', token);
            formData.append('caption', safeCaption);
            const blob = new Blob([new Uint8Array(imageBuffer)], { type: 'image/png' });
            formData.append('source', blob, 'product-post.png');

            const fbPhotoRes = await fetch(`https://graph.facebook.com/v21.0/${pageId}/photos`, {
              method: 'POST',
              body: formData,
            });
            const fbPhotoData = await fbPhotoRes.json();

            if (fbPhotoData.error) {
              results.facebook = {
                success: false,
                message: `Meta API Error: ${fbPhotoData.error.message}`,
                errorDetails: `Code ${fbPhotoData.error.code} (${fbPhotoData.error.type}): ${fbPhotoData.error.message}`,
                timestamp: new Date().toISOString(),
              };
            } else {
              results.facebook = {
                success: true,
                message: 'Published directly to Facebook Page!',
                postId: fbPhotoData.id || fbPhotoData.post_id,
                postUrl: `https://facebook.com/${fbPhotoData.post_id || fbPhotoData.id}`,
                timestamp: new Date().toISOString(),
              };
            }
          } else {
            // Case 2: Post to Feed via Graph API /{page-id}/feed
            const fbFeedRes = await fetch(`https://graph.facebook.com/v21.0/${pageId}/feed`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                message: safeCaption,
                link: safeProductUrl,
                access_token: token,
              }),
            });
            const fbFeedData = await fbFeedRes.json();

            if (fbFeedData.error) {
              results.facebook = {
                success: false,
                message: `Meta API Error: ${fbFeedData.error.message}`,
                errorDetails: fbFeedData.error.message,
                timestamp: new Date().toISOString(),
              };
            } else {
              results.facebook = {
                success: true,
                message: 'Published to Facebook Page Feed!',
                postId: fbFeedData.id,
                postUrl: `https://facebook.com/${fbFeedData.id}`,
                timestamp: new Date().toISOString(),
              };
            }
          }
        }

        // -------------------------------------------------------------------
        // INSTAGRAM BUSINESS DIRECT PUBLISHING (Official Graph API Container Flow)
        // -------------------------------------------------------------------
        else if (platform === 'instagram') {
          const igAcc = secureAccounts.get('instagram');
          const fbAcc = secureAccounts.get('facebook');
          const token = igAcc?.pageAccessToken || fbAcc?.pageAccessToken;
          const igUserId = igAcc?.instagramAccountId;

          if (!token || !igUserId) {
            results.instagram = {
              success: false,
              message: 'Instagram Professional account not connected or missing permissions.',
              errorDetails: 'Requires instagram_content_publish permission and connected Instagram Business Account ID.',
              timestamp: new Date().toISOString(),
            };
            continue;
          }

          if (!publicImageUrl) {
            results.instagram = {
              success: false,
              message: 'Instagram Graph API requires a valid image URL for media container creation.',
              timestamp: new Date().toISOString(),
            };
            continue;
          }

          // Step 1: Create Media Container POST /{ig-user-id}/media
          const containerRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              image_url: publicImageUrl,
              caption: safeCaption,
              access_token: token,
            }),
          });
          const containerData = await containerRes.json();

          if (containerData.error || !containerData.id) {
            results.instagram = {
              success: false,
              message: `Instagram Container Error: ${containerData.error?.message || 'Failed to create container'}`,
              errorDetails: containerData.error?.message || 'Check image aspect ratio and token permissions.',
              timestamp: new Date().toISOString(),
            };
            continue;
          }

          const creationId = containerData.id;

          // Step 2: Publish Media Container POST /{ig-user-id}/media_publish
          const publishRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media_publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              creation_id: creationId,
              access_token: token,
            }),
          });
          const publishData = await publishRes.json();

          if (publishData.error) {
            results.instagram = {
              success: false,
              message: `Instagram Publish Error: ${publishData.error.message}`,
              errorDetails: publishData.error.message,
              timestamp: new Date().toISOString(),
            };
          } else {
            results.instagram = {
              success: true,
              message: 'Published directly to Instagram Business account (@onalaastore.lb)!',
              postId: publishData.id,
              postUrl: 'https://www.instagram.com/onalaastore.lb/',
              timestamp: new Date().toISOString(),
            };
          }
        }

        // -------------------------------------------------------------------
        // TELEGRAM CHANNEL DIRECT BROADCAST (Telegram Bot API)
        // -------------------------------------------------------------------
        else if (platform === 'telegram') {
          const tgAcc = secureAccounts.get('telegram');
          const botToken = tgAcc?.telegramBotToken;
          const chatId = tgAcc?.telegramChannelId;

          if (!botToken || !chatId) {
            results.telegram = {
              success: false,
              message: 'Telegram Bot credentials not configured.',
              errorDetails: 'Missing bot token or channel ID. Configure in Settings.',
              timestamp: new Date().toISOString(),
            };
            continue;
          }

          if (imageBuffer) {
            const formData = new FormData();
            formData.append('chat_id', chatId);
            formData.append('caption', safeCaption.slice(0, 1024)); // Telegram caption limit 1024 chars
            const blob = new Blob([new Uint8Array(imageBuffer)], { type: 'image/png' });
            formData.append('photo', blob, 'post.png');

            // Add interactive inline buttons
            formData.append('reply_markup', JSON.stringify({
              inline_keyboard: [
                [
                  { text: '💬 Order via WhatsApp (70773067)', url: 'https://wa.me/96170773067' },
                  { text: '🌐 View on Store', url: safeProductUrl }
                ]
              ]
            }));

            const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
              method: 'POST',
              body: formData,
            });
            const tgData = await tgRes.json();

            if (!tgData.ok) {
              results.telegram = {
                success: false,
                message: `Telegram Error: ${tgData.description}`,
                errorDetails: tgData.description,
                timestamp: new Date().toISOString(),
              };
            } else {
              const cleanChannel = chatId.replace('@', '');
              results.telegram = {
                success: true,
                message: `Broadcasted to Telegram channel ${chatId}!`,
                postId: String(tgData.result.message_id),
                postUrl: `https://t.me/${cleanChannel}/${tgData.result.message_id}`,
                timestamp: new Date().toISOString(),
              };
            }
          } else {
            const tgText = [safeCaption, safeProductUrl ? `🔗 ${safeProductUrl}` : '']
              .filter(Boolean)
              .join('\n\n')
              .slice(0, 4096);
            const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chatId,
                text: tgText,
              }),
            });
            const tgData = await tgRes.json();

            if (!tgData.ok) {
              results.telegram = {
                success: false,
                message: `Telegram Error: ${tgData.description}`,
                timestamp: new Date().toISOString(),
              };
            } else {
              results.telegram = {
                success: true,
                message: `Sent to Telegram channel!`,
                postId: String(tgData.result.message_id),
                timestamp: new Date().toISOString(),
              };
            }
          }
        }

        // -------------------------------------------------------------------
        // OTHER PLATFORMS (WhatsApp, WhatsApp Status, X, TikTok)
        // -------------------------------------------------------------------
        else {
          results[platform] = {
            success: true,
            message: `Ready for 1-click sharing via official ${platform} protocol.`,
            timestamp: new Date().toISOString(),
          };
        }
      } catch (platformErr) {
        results[platform] = {
          success: false,
          message: platformErr instanceof Error ? platformErr.message : 'Publish execution error',
          timestamp: new Date().toISOString(),
        };
      }
    }

    // Save publish log
    const logEntry: SocialPublishLog = {
      id: `log-${Date.now()}`,
      postId: postId || `post-${Date.now()}`,
      productId: productId || 'unknown',
      productName: productName || 'Product',
      platforms,
      results,
      caption: safeCaption,
      imageUrl: publicImageUrl,
      createdAt: new Date().toISOString(),
    };

    publishLogs.unshift(logEntry);
    savePublishLogs(publishLogs);

    res.json({
      success: true,
      results,
      logId: logEntry.id,
      publicImageUrl,
    });
  });

  // Get publishing history and logs
  app.get('/api/social/logs', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({ success: true, logs: publishLogs });
  });

  // Developer & Meta API Setup Guide endpoint
  app.get('/api/social/setup-docs', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({
      success: true,
      metaApiVersion: 'v21.0',
      requiredPermissions: [
        { permission: 'pages_show_list', purpose: 'List authorized Facebook Pages' },
        { permission: 'pages_read_engagement', purpose: 'Read Page status and performance' },
        { permission: 'pages_manage_posts', purpose: 'Directly publish photos and feed updates to Page' },
        { permission: 'instagram_basic', purpose: 'Access linked Instagram Professional Account ID' },
        { permission: 'instagram_content_publish', purpose: 'Create and publish Instagram Media Containers directly' },
      ],
      steps: [
        '1. Go to developers.facebook.com and create a Business App.',
        '2. Add "Facebook Login for Business" and "Instagram Graph API" products.',
        '3. In Graph API Explorer, select your App and request the required permissions.',
        '4. Generate a Never-Expiring Page Access Token.',
        '5. Connect your Instagram Professional account to your Facebook Page.',
        '6. Paste your Page ID and Page Access Token into Social Media Manager > Accounts in Admin.',
      ],
    });
  });

  // ON ALAA STORE Product Assistant endpoint (server-side Gemini API)
  app.post('/api/product-assistant/ask', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error:
          'ON ALAA STORE Assistant is currently unavailable because GEMINI_API_KEY is not configured in server environment settings.',
      });
    }

    const {
      productName = '',
      brand = '',
      category = '',
      price = 0,
      selectedColor = '',
      selectedCapacity = '',
      warrantyMonths = 12,
      description = '',
      specifications = [],
      question = '',
      lang = 'en',
    } = req.body || {};

    const cleanQuestion = typeof question === 'string' ? question.trim() : '';
    if (!cleanQuestion) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a question about this product.',
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const specLines = Array.isArray(specifications)
        ? specifications
            .slice(0, 14)
            .map((s: { label?: string; value?: string }) => `- ${s.label || 'Spec'}: ${s.value || ''}`)
            .join('\n')
        : '';

      const productContext = [
        `Product: ${productName}`,
        `Brand: ${brand}`,
        `Category: ${category}`,
        `Unit Price: $${Number(price) || 0} USD`,
        selectedColor ? `Selected Color: ${selectedColor}` : '',
        selectedCapacity ? `Selected Capacity/Edition: ${selectedCapacity}` : '',
        `Official Warranty: ${Number(warrantyMonths) || 12} months`,
        description ? `Overview: ${description}` : '',
        specLines ? `Specifications:\n${specLines}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const { result: response, modelUsed } = await executeWithGeminiRetryAndFallback({
        primaryModel: 'gemini-4-hydrogen',
        fallbackModel: 'gemini-3.1-flash-lite',
        maxPrimaryAttempts: 2,
        maxFallbackAttempts: 2,
        baseDelayMs: 450,
        invoke: (model) =>
          ai.models.generateContent({
            model,
            contents: `Product Context:\n${productContext}\n\nShopper Question: ${cleanQuestion}`,
            config: {
              systemInstruction:
                lang === 'ar'
                  ? 'أنت مساعد ON ALAA STORE المختص بالمنتجات التقنية في لبنان. أجب باختصار ودقة عالية (2-4 جمل أو نقاط موجزة) اعتماداً على مواصفات المنتج المقدمة فقط، وباللغة العربية الواضحة.'
                  : 'You are the ON ALAA STORE Assistant, a concise luxury tech shopping advisor in Lebanon (based in Chouf, all-Lebanon delivery, WhatsApp 70773067). Answer in 2-4 crisp, helpful sentences based strictly on the provided product facts.',
            },
          }),
      });

      const answer = (response.text || '').trim();
      if (!answer) {
        return res.status(502).json({
          success: false,
          error: 'ON ALAA STORE Assistant received an empty response from the model. Please try again.',
        });
      }

      return res.json({ success: true, answer, model: modelUsed });
    } catch (error: unknown) {
      const parsed = parseGeminiSdkError(error);
      return res.status(parsed.httpStatus).json({
        success: false,
        error: parsed.userMessage,
      });
    }
  });

  // =========================================================================
  // 3a. SERVER-CACHED FIRESTORE QUOTA PROBE & CROSS-BROWSER SHARED WISHLISTS
  // =========================================================================
  let cachedFirestoreStatus: {
    available: boolean;
    quotaExceeded: boolean;
    checkedAt: number;
  } | null = null;
  let inFlightFirestoreProbe: Promise<{
    available: boolean;
    quotaExceeded: boolean;
    checkedAt: number;
  }> | null = null;

  app.get('/api/firestore/status', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const now = Date.now();
    const cacheTtlMs = cachedFirestoreStatus?.quotaExceeded ? 15 * 60_000 : 60_000;
    if (cachedFirestoreStatus && now - cachedFirestoreStatus.checkedAt < cacheTtlMs) {
      res.json({ success: true, ...cachedFirestoreStatus, cached: true });
      return;
    }

    if (!inFlightFirestoreProbe) {
      inFlightFirestoreProbe = (async () => {
        const projectId = resolveFirebaseProjectId();
        const databaseId = resolveFirebaseDatabaseId();
        const apiKey = resolveFirebaseApiKey();
        const keyParam = apiKey ? `&key=${encodeURIComponent(apiKey)}` : '';
        let available = true;
        let quotaExceeded = false;
        try {
          const probeRes = await fetch(
            `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/products?pageSize=1${keyParam}`,
            { method: 'GET', signal: AbortSignal.timeout(3000) }
          );
          if (probeRes.status === 429) {
            available = false;
            quotaExceeded = true;
          } else if (!probeRes.ok) {
            let bodyText = '';
            try {
              bodyText = await probeRes.text();
            } catch {
              bodyText = '';
            }
            if (/RESOURCE_EXHAUSTED|quota limit exceeded|daily read units/i.test(bodyText)) {
              available = false;
              quotaExceeded = true;
            } else if (probeRes.status === 403 || probeRes.status >= 500) {
              available = false;
            }
          }
        } catch {
          available = false;
        }
        const status = { available, quotaExceeded, checkedAt: Date.now() };
        cachedFirestoreStatus = status;
        inFlightFirestoreProbe = null;
        return status;
      })();
    }

    const result = await inFlightFirestoreProbe;
    res.json({ success: true, ...result, cached: false });
  });

  const DEFAULT_LBP_MARKET_RATE = 89500;
  const LBP_RATE_CACHE_TTL_MS = 10 * 60 * 1000;
  let cachedLbpRate: {
    rate: number;
    source: 'live' | 'fallback';
    provider: string;
    fetchedAt: string;
    checkedAt: number;
  } | null = null;
  let inFlightLbpRateFetch: Promise<{
    rate: number;
    source: 'live' | 'fallback';
    provider: string;
    fetchedAt: string;
    checkedAt: number;
  }> | null = null;

  app.get('/api/rates/lbp', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const forceRefresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
    const now = Date.now();

    if (!forceRefresh && cachedLbpRate && now - cachedLbpRate.checkedAt < LBP_RATE_CACHE_TTL_MS) {
      res.json({ success: true, ...cachedLbpRate, cached: true });
      return;
    }

    if (!inFlightLbpRateFetch || forceRefresh) {
      inFlightLbpRateFetch = (async () => {
        let rate = cachedLbpRate?.rate ?? DEFAULT_LBP_MARKET_RATE;
        let source: 'live' | 'fallback' = 'fallback';
        let provider = 'Lebanon Parallel Market Reference';
        const fetchedAt = new Date().toISOString();

        try {
          const fxRes = await fetch('https://open.er-api.com/v6/latest/USD', {
            method: 'GET',
            signal: AbortSignal.timeout(3500),
          });
          if (fxRes.ok) {
            const payload = (await fxRes.json().catch(() => null)) as {
              rates?: { LBP?: unknown };
            } | null;
            const liveLbp = Number(payload?.rates?.LBP);
            if (Number.isFinite(liveLbp) && liveLbp >= 1000 && liveLbp <= 1_000_000) {
              rate = Math.round(liveLbp);
              source = 'live';
              provider = 'Open Exchange Rates (USD/LBP)';
            }
          }
        } catch {
          // Graceful fallback to previous live or parallel market reference rate
        }

        const record = {
          rate,
          source,
          provider,
          fetchedAt,
          checkedAt: Date.now(),
        };
        cachedLbpRate = record;
        inFlightLbpRateFetch = null;
        return record;
      })();
    }

    const result = await inFlightLbpRateFetch;
    res.json({ success: true, ...result, cached: false });
  });

  app.post('/api/wishlists', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    const cleanIds = sanitizeSharedProductIds(
      Array.isArray(req.body?.productIds) ? req.body.productIds : []
    );
    const lang: 'en' | 'ar' = req.body?.lang === 'ar' ? 'ar' : 'en';

    if (!isValidWishlistShareId(rawId)) {
      res.status(400).json({ success: false, error: 'Invalid shared wishlist ID.' });
      return;
    }
    if (cleanIds.length === 0) {
      res.status(400).json({
        success: false,
        error: 'Wishlist must contain at least one valid product ID.',
      });
      return;
    }

    const record: ServerSharedWishlistRecord = {
      id: rawId,
      productIds: cleanIds,
      itemCount: cleanIds.length,
      lang,
      createdAt:
        typeof req.body?.createdAt === 'string' && req.body.createdAt.trim()
          ? req.body.createdAt.trim()
          : new Date().toISOString(),
    };

    delete sharedWishlistsStore[rawId];
    sharedWishlistsStore[rawId] = record;
    saveSharedWishlistsStore(sharedWishlistsStore);

    res.status(200).json({ success: true, record });
  });

  app.get('/api/wishlists/:id', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!isValidWishlistShareId(rawId)) {
      res.status(400).json({ success: false, error: 'Invalid wishlist identifier.' });
      return;
    }

    const found = sharedWishlistsStore[rawId] || null;
    if (!found) {
      res.status(200).json({ success: true, found: false, record: null });
      return;
    }

    res.status(200).json({ success: true, found: true, record: found });
  });

  // =========================================================================
  // 3b. PERSISTENT CATALOG PRODUCTS & MEDIA UPLOAD API
  // =========================================================================
  let cachedStorageAvailability: { bucket: string; available: boolean; checkedAt: number } | null = null;

  app.get('/api/catalog/storage-status', requireAdminAuth, async (_req: Request, res: Response) => {
    let bucket = process.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '';
    if (!bucket) {
      try {
        const cfgRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
        const cfg = JSON.parse(cfgRaw) as { storageBucket?: string };
        if (typeof cfg?.storageBucket === 'string') {
          bucket = cfg.storageBucket.trim();
        }
      } catch {
        // Ignore config read errors
      }
    }

    if (!bucket) {
      res.json({ success: true, available: false, bucket: '' });
      return;
    }

    const now = Date.now();
    if (
      cachedStorageAvailability &&
      cachedStorageAvailability.bucket === bucket &&
      now - cachedStorageAvailability.checkedAt < 60_000
    ) {
      res.json({
        success: true,
        available: cachedStorageAvailability.available,
        bucket,
      });
      return;
    }

    let available = false;
    try {
      const probeRes = await fetch(
        `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o?maxResults=1`,
        { method: 'GET', signal: AbortSignal.timeout(2000) }
      );
      available = probeRes.status !== 404;
    } catch {
      available = false;
    }

    cachedStorageAvailability = { bucket, available, checkedAt: now };
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, available, bucket });
  });

  app.get('/api/catalog/media', requireAdminAuth, (req: Request, res: Response) => {
    const session = (req as Request & { adminSession?: AdminSessionPayload }).adminSession;
    if (!session || !['super_admin', 'editor', 'manager'].includes(session.role)) {
      res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        error: 'Insufficient permissions to browse uploaded catalog media.',
      });
      return;
    }
    const primaryFiles = listCatalogMediaFiles(CATALOG_MEDIA_DIR);
    const bundledFiles =
      CATALOG_MEDIA_DIR !== BUNDLED_CATALOG_MEDIA_DIR
        ? listCatalogMediaFiles(BUNDLED_CATALOG_MEDIA_DIR)
        : [];
    const primaryAttachmentFiles = listCatalogAttachmentFiles(CATALOG_ATTACHMENTS_DIR);
    const bundledAttachmentFiles =
      CATALOG_ATTACHMENTS_DIR !== BUNDLED_CATALOG_ATTACHMENTS_DIR
        ? listCatalogAttachmentFiles(BUNDLED_CATALOG_ATTACHMENTS_DIR)
        : [];
    const mergedByUrl = new Map<string, (typeof primaryFiles)[number]>();
    for (const f of bundledFiles) mergedByUrl.set(f.url, f);
    for (const f of bundledAttachmentFiles) mergedByUrl.set(f.url, f);
    for (const f of primaryFiles) mergedByUrl.set(f.url, f);
    for (const f of primaryAttachmentFiles) mergedByUrl.set(f.url, f);

    const sortedFiles = Array.from(mergedByUrl.values()).sort(
      (a, b) => b.uploadedAtMs - a.uploadedAtMs
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      files: sortedFiles,
    });
  });

  app.get('/api/catalog/media/:filename', (req: Request, res: Response) => {
    const requestedName = typeof req.params.filename === 'string' ? req.params.filename : '';
    const resolved =
      resolveExistingCatalogMediaPath(CATALOG_MEDIA_DIR, requestedName) ||
      (CATALOG_MEDIA_DIR !== BUNDLED_CATALOG_MEDIA_DIR
        ? resolveExistingCatalogMediaPath(BUNDLED_CATALOG_MEDIA_DIR, requestedName)
        : null);
    if (!resolved || !fs.existsSync(resolved.filePath)) {
      const publicFallback = resolveLegacyCatalogMediaPublicFallbackPath(
        path.resolve(__dirname, 'public'),
        requestedName
      );
      if (publicFallback) {
        res.setHeader('Content-Type', publicFallback.mimeType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Media-Fallback', 'brand-placeholder');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.sendFile(publicFallback.filePath);
        return;
      }
      res.status(404).json({
        success: false,
        code: 'MEDIA_NOT_FOUND',
        error: 'Catalog media file not found.',
      });
      return;
    }
    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved.filePath);
  });

  const extractUploadRequestPayload = (
    req: Request,
    mode: 'image' | 'attachment'
  ): ReturnType<typeof parseMultipartImageUpload> => {
    const contentType =
      typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : '';
    const contentTypeLower = contentType.toLowerCase();

    if (Buffer.isBuffer(req.body)) {
      if (contentTypeLower.includes('multipart/form-data')) {
        return mode === 'image'
          ? parseMultipartImageUpload(req.body, contentType)
          : parseMultipartFileUpload(req.body, contentType, 'attachment.pdf');
      }
      if (contentTypeLower.includes('application/json')) {
        try {
          const obj = JSON.parse(req.body.toString('utf8')) as {
            dataUrl?: unknown;
            fileName?: unknown;
          };
          if (typeof obj?.dataUrl === 'string') {
            return mode === 'image'
              ? parseDataUrlImageUpload(
                  obj.dataUrl,
                  typeof obj.fileName === 'string' ? obj.fileName : 'product-image'
                )
              : parseDataUrlAttachmentUpload(
                  obj.dataUrl,
                  typeof obj.fileName === 'string' ? obj.fileName : 'attachment.pdf'
                );
          }
        } catch {
          return null;
        }
      }
      const headerName =
        typeof req.headers['x-file-name'] === 'string' && req.headers['x-file-name'].trim()
          ? path.basename(req.headers['x-file-name'].trim())
          : mode === 'image'
          ? 'product-image'
          : 'attachment.pdf';
      return {
        fileName: headerName,
        mimeType: contentType.split(';')[0].trim().toLowerCase() || 'application/octet-stream',
        buffer: req.body,
      };
    }

    if (typeof req.body === 'string') {
      const trimmed = req.body.trim();
      if (contentTypeLower.includes('application/json') || trimmed.startsWith('{')) {
        try {
          const parsedJson = JSON.parse(trimmed) as { dataUrl?: unknown; fileName?: unknown };
          if (typeof parsedJson?.dataUrl === 'string') {
            return mode === 'image'
              ? parseDataUrlImageUpload(
                  parsedJson.dataUrl,
                  typeof parsedJson.fileName === 'string' ? parsedJson.fileName : 'product-image'
                )
              : parseDataUrlAttachmentUpload(
                  parsedJson.dataUrl,
                  typeof parsedJson.fileName === 'string' ? parsedJson.fileName : 'attachment.pdf'
                );
          }
        } catch {
          // Fall through
        }
      }
      if (contentTypeLower.includes('multipart/form-data')) {
        const buf = Buffer.from(req.body, 'latin1');
        return mode === 'image'
          ? parseMultipartImageUpload(buf, contentType)
          : parseMultipartFileUpload(buf, contentType, 'attachment.pdf');
      }
    }

    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      const bodyObj = req.body as { dataUrl?: unknown; fileName?: unknown };
      if (typeof bodyObj.dataUrl === 'string') {
        return mode === 'image'
          ? parseDataUrlImageUpload(
              bodyObj.dataUrl,
              typeof bodyObj.fileName === 'string' ? bodyObj.fileName : 'product-image'
            )
          : parseDataUrlAttachmentUpload(
              bodyObj.dataUrl,
              typeof bodyObj.fileName === 'string' ? bodyObj.fileName : 'attachment.pdf'
            );
      }
    }

    return null;
  };

  app.post(
    '/api/catalog/upload-image',
    requireAdminAuth,
    express.raw({ type: ['multipart/form-data', 'image/*', 'application/octet-stream'], limit: '35mb' }),
    (req: Request, res: Response) => {
      const session = (req as Request & { adminSession?: AdminSessionPayload }).adminSession;
      if (!session || !['super_admin', 'editor', 'manager'].includes(session.role)) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          error: 'Insufficient permissions to upload catalog product images.',
        });
        return;
      }

      try {
        const parsed = extractUploadRequestPayload(req, 'image');
        if (!parsed) {
          res.status(400).json({
            success: false,
            code: 'INVALID_IMAGE_PAYLOAD',
            error:
              'No image file found in upload request. Please upload a valid JPG, PNG, or WebP image.',
          });
          return;
        }

        const validated = validateUploadedImageBuffer(
          parsed.buffer,
          parsed.mimeType,
          CATALOG_MEDIA_MAX_UPLOAD_BYTES
        );
        if (!validated.valid) {
          res.status(validated.statusCode).json({
            success: false,
            code: validated.code || 'IMAGE_VALIDATION_FAILED',
            error: validated.error,
          });
          return;
        }

        const persisted = persistCatalogMediaFile(CATALOG_MEDIA_DIR, validated);
        res.status(200).json({
          success: true,
          url: persisted.publicUrl,
          path: persisted.publicUrl,
          storagePath: persisted.storagePath,
          fileName: persisted.fileName,
          mimeType: validated.mimeType,
          sizeBytes: validated.buffer.length,
          persistence: IS_EPHEMERAL_RUNTIME_FS ? 'ephemeral' : 'disk',
        });
      } catch (err) {
        console.error('Catalog image upload failed:', err);
        res.status(500).json({
          success: false,
          code: 'SERVER_UPLOAD_WRITE_FAILED',
          error: 'Failed to save uploaded product image on server.',
        });
      }
    },
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      const errObj = err as { status?: number; type?: string; message?: string };
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 && errObj.status < 600
          ? errObj.status
          : errObj?.type === 'entity.too.large'
          ? 413
          : 400;
      const message =
        status === 413
          ? 'Uploaded image exceeds maximum upload size limit. Please choose a smaller JPG, PNG, or WebP file.'
          : errObj?.message || 'Malformed image upload payload.';
      res.status(status).json({
        success: false,
        code: status === 413 ? 'IMAGE_TOO_LARGE' : 'MALFORMED_IMAGE_UPLOAD',
        error: message,
      });
    }
  );

  app.get('/api/catalog/attachments/:filename', (req: Request, res: Response) => {
    const requestedName = typeof req.params.filename === 'string' ? req.params.filename : '';
    const primaryResolved = resolveSafeCatalogAttachmentPath(CATALOG_ATTACHMENTS_DIR, requestedName);
    const bundledResolved =
      !primaryResolved || !fs.existsSync(primaryResolved.filePath)
        ? CATALOG_ATTACHMENTS_DIR !== BUNDLED_CATALOG_ATTACHMENTS_DIR
          ? resolveSafeCatalogAttachmentPath(BUNDLED_CATALOG_ATTACHMENTS_DIR, requestedName)
          : null
        : null;
    const resolved =
      primaryResolved && fs.existsSync(primaryResolved.filePath) ? primaryResolved : bundledResolved;

    if (!resolved || !fs.existsSync(resolved.filePath)) {
      res.status(404).json({
        success: false,
        code: 'ATTACHMENT_NOT_FOUND',
        error: 'Catalog attachment file not found.',
      });
      return;
    }

    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${resolved.downloadName}"`);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved.filePath);
  });

  app.post(
    '/api/catalog/upload-attachment',
    requireAdminAuth,
    express.raw({
      type: ['multipart/form-data', 'application/*', 'text/*', 'image/*'],
      limit: '20mb',
    }),
    (req: Request, res: Response) => {
      const session = (req as Request & { adminSession?: AdminSessionPayload }).adminSession;
      if (!session || !['super_admin', 'editor', 'manager'].includes(session.role)) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          error: 'Insufficient permissions to upload product attachments.',
        });
        return;
      }

      try {
        const parsed = extractUploadRequestPayload(req, 'attachment');
        if (!parsed) {
          res.status(400).json({
            success: false,
            code: 'INVALID_ATTACHMENT_PAYLOAD',
            error:
              'No attachment file found in upload request. Allowed formats: PDF, DOC, DOCX, XLS, XLSX, TXT, CSV, ZIP, JSON, JPG, PNG, WebP.',
          });
          return;
        }

        const validated = validateUploadedAttachmentBuffer(
          parsed.buffer,
          parsed.fileName,
          parsed.mimeType,
          CATALOG_ATTACHMENT_MAX_UPLOAD_BYTES
        );
        if (!validated.valid) {
          res.status(validated.statusCode).json({
            success: false,
            code: validated.code,
            error: validated.error,
          });
          return;
        }

        const persisted = persistCatalogAttachmentFile(CATALOG_ATTACHMENTS_DIR, validated);
        res.status(200).json({
          success: true,
          url: persisted.publicUrl,
          path: persisted.publicUrl,
          storagePath: persisted.storagePath,
          fileName: validated.originalFileName,
          serverFileName: persisted.fileName,
          mimeType: validated.mimeType,
          sizeBytes: validated.buffer.length,
          persistence: IS_EPHEMERAL_RUNTIME_FS ? 'ephemeral' : 'disk',
        });
      } catch (err) {
        console.error('Catalog attachment upload failed:', err);
        res.status(500).json({
          success: false,
          code: 'SERVER_ATTACHMENT_WRITE_FAILED',
          error: 'Failed to save uploaded product attachment on server.',
        });
      }
    },
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      const errObj = err as { status?: number; type?: string; message?: string };
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 && errObj.status < 600
          ? errObj.status
          : errObj?.type === 'entity.too.large'
          ? 413
          : 400;
      const message =
        status === 413
          ? 'Attachment exceeds maximum 15MB upload size limit.'
          : errObj?.message || 'Malformed attachment upload payload.';
      res.status(status).json({
        success: false,
        code: status === 413 ? 'ATTACHMENT_TOO_LARGE' : 'MALFORMED_ATTACHMENT_UPLOAD',
        error: message,
      });
    }
  );

  app.get('/api/catalog/bundles', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      bundles: catalogBundlesStore,
    });
  });

  app.put('/api/catalog/bundles', requireAdminAuth, (req: Request, res: Response) => {
    const session = (req as Request & { adminSession?: AdminSessionPayload }).adminSession;
    if (!session || !['super_admin', 'editor', 'manager'].includes(session.role)) {
      res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        error: 'Insufficient permissions to modify Bundle & Save packs.',
      });
      return;
    }

    const validated = validateAndSanitizeBundleDefinitions(req.body?.bundles);
    if (!validated.ok) {
      res.status(400).json({
        success: false,
        code: 'INVALID_BUNDLES_PAYLOAD',
        error: validated.error,
      });
      return;
    }

    catalogBundlesStore = validated.bundles;
    const saved = saveCatalogBundlesStore(catalogBundlesStore);
    if (!saved && !IS_EPHEMERAL_RUNTIME_FS) {
      res.status(500).json({
        success: false,
        code: 'BUNDLES_DISK_WRITE_FAILED',
        error: 'Failed to save Bundle & Save packs to server storage.',
      });
      return;
    }

    res.status(200).json({
      success: true,
      bundles: catalogBundlesStore,
    });
  });

  app.get('/api/catalog/products', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      records: catalogStore.records,
      deletedIds: catalogStore.deletedIds,
    });
  });

  const handleSaveCatalogProduct = (req: Request, res: Response) => {
    let rawParamId = '';
    try {
      const session = (req as Request & { adminSession?: AdminSessionPayload }).adminSession;
      if (!session || !['super_admin', 'editor', 'manager'].includes(session.role)) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          error: 'Insufficient permissions to modify catalog products.',
        });
        return;
      }

      const bodyProduct = req.body?.product as Record<string, unknown> | undefined;
      if (!bodyProduct || typeof bodyProduct !== 'object' || Array.isArray(bodyProduct)) {
        res.status(400).json({
          success: false,
          code: 'INVALID_PRODUCT_PAYLOAD',
          error: 'Product payload is required.',
        });
        return;
      }

      const toSafeString = (val: unknown, fallback = ''): string => {
        if (typeof val === 'string') return val;
        if (typeof val === 'number' || typeof val === 'boolean') return String(val);
        return fallback;
      };
      const toSafeNumberInput = (val: unknown, fallback: number): number | string => {
        if (typeof val === 'number' || typeof val === 'string') return val;
        return fallback;
      };

      rawParamId =
        typeof req.params.id === 'string' && req.params.id.trim()
          ? req.params.id.trim()
          : typeof req.body?.id === 'string' && req.body.id.trim()
          ? req.body.id.trim()
          : typeof bodyProduct.id === 'string'
          ? bodyProduct.id.trim()
          : '';
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(rawParamId)) {
        res.status(400).json({
          success: false,
          code: 'INVALID_PRODUCT_ID',
          error: 'Invalid product ID format. Use letters, numbers, hyphens, or underscores.',
        });
        return;
      }

      const validation = validateAdminProductForm({
        name: toSafeString(bodyProduct.name),
        nameAr: typeof bodyProduct.nameAr === 'string' ? bodyProduct.nameAr : undefined,
        brand: toSafeString(bodyProduct.brand),
        category: toSafeString(bodyProduct.category),
        subcategory: typeof bodyProduct.subcategory === 'string' ? bodyProduct.subcategory : undefined,
        sku: toSafeString(bodyProduct.sku, rawParamId),
        barcode: typeof bodyProduct.barcode === 'string' ? bodyProduct.barcode : undefined,
        price: toSafeNumberInput(bodyProduct.price, 0),
        originalPrice: toSafeNumberInput(bodyProduct.originalPrice ?? bodyProduct.price, 0),
        stock: toSafeNumberInput(bodyProduct.stock, 0),
        lowStockThreshold: toSafeNumberInput(bodyProduct.lowStockThreshold, 3),
        warrantyMonths: toSafeNumberInput(bodyProduct.warrantyMonths, 12),
        images: Array.isArray(bodyProduct.images) ? (bodyProduct.images as string[]) : undefined,
        videoUrl: typeof bodyProduct.videoUrl === 'string' ? bodyProduct.videoUrl : undefined,
        description:
          typeof bodyProduct.description === 'string' && bodyProduct.description.trim()
            ? bodyProduct.description
            : DEFAULT_DESCRIPTION_EN,
        descriptionAr:
          typeof bodyProduct.descriptionAr === 'string' && bodyProduct.descriptionAr.trim()
            ? bodyProduct.descriptionAr
            : DEFAULT_DESCRIPTION_AR,
      });

      if (!validation.valid) {
        res.status(400).json({
          success: false,
          code: 'VALIDATION_FAILED',
          error: validation.errors[0] || 'Invalid product fields.',
          errors: validation.errors,
        });
        return;
      }

      const n = validation.normalized;
      const safeColorImages =
        bodyProduct.colorImages &&
        typeof bodyProduct.colorImages === 'object' &&
        !Array.isArray(bodyProduct.colorImages)
          ? (bodyProduct.colorImages as Record<string, string>)
          : {};

      const sanitizedProduct: Product = {
        id: sanitizeProductId(rawParamId),
        name: n.name,
        nameAr: n.nameAr,
        brand: n.brand,
        category: n.category,
        subcategory: n.subcategory,
        sku: n.sku,
        barcode: n.barcode,
        price: n.price,
        originalPrice: n.originalPrice,
        discountPercentage: n.discountPercentage,
        stock: n.stock,
        lowStockThreshold: n.lowStockThreshold,
        images: n.images,
        ...(Array.isArray(bodyProduct.mediaFiles)
          ? { mediaFiles: (bodyProduct.mediaFiles as Product['mediaFiles'])?.slice(0, 50) }
          : {}),
        ...(Array.isArray(bodyProduct.attachments)
          ? { attachments: (bodyProduct.attachments as Product['attachments'])?.slice(0, 20) }
          : {}),
        ...(n.videoUrl ? { videoUrl: n.videoUrl } : {}),
        description: n.description,
        descriptionAr: n.descriptionAr,
        specifications: Array.isArray(bodyProduct.specifications)
          ? (bodyProduct.specifications as Product['specifications'])?.slice(0, 60) || []
          : [],
        colors: Array.isArray(bodyProduct.colors)
          ? (bodyProduct.colors as Product['colors'])?.slice(0, 30) || []
          : [],
        colorImages: safeColorImages,
        variants: Array.isArray(bodyProduct.variants)
          ? (bodyProduct.variants as Product['variants'])?.slice(0, 50) || []
          : [],
        rating:
          typeof bodyProduct.rating === 'number' && Number.isFinite(bodyProduct.rating)
            ? bodyProduct.rating
            : 5.0,
        reviewCount:
          typeof bodyProduct.reviewCount === 'number' && Number.isFinite(bodyProduct.reviewCount)
            ? Math.max(0, Math.round(bodyProduct.reviewCount))
            : 0,
        soldCount:
          typeof bodyProduct.soldCount === 'number' && Number.isFinite(bodyProduct.soldCount)
            ? Math.max(0, Math.round(bodyProduct.soldCount))
            : 0,
        ...(Array.isArray(bodyProduct.reviews)
          ? { reviews: (bodyProduct.reviews as Product['reviews'])?.slice(0, 50) }
          : {}),
        isSpecialOffer: Boolean(bodyProduct.isSpecialOffer),
        ...(typeof bodyProduct.offerExpiresAt === 'string' && bodyProduct.offerExpiresAt.trim()
          ? { offerExpiresAt: bodyProduct.offerExpiresAt.trim() }
          : {}),
        isFeatured: Boolean(bodyProduct.isFeatured),
        isNewArrival: Boolean(bodyProduct.isNewArrival),
        isBestSeller: Boolean(bodyProduct.isBestSeller),
        isPublished: bodyProduct.isPublished !== false,
        warrantyMonths: n.warrantyMonths,
        ...(typeof bodyProduct.warrantyTerms === 'string' && bodyProduct.warrantyTerms.trim()
          ? { warrantyTerms: bodyProduct.warrantyTerms.trim() }
          : {}),
        createdAt:
          typeof bodyProduct.createdAt === 'string' && bodyProduct.createdAt.trim()
            ? bodyProduct.createdAt.trim()
            : new Date().toISOString(),
      };

      let promotedProduct = sanitizedProduct;
      try {
        promotedProduct = promoteProductInlineMediaToDisk(
          sanitizedProduct,
          CATALOG_MEDIA_DIR
        ).product;
      } catch (mediaErr) {
        console.error('[CatalogSave] Failed to promote inline media to disk:', {
          productId: sanitizedProduct.id,
          mediaDir: CATALOG_MEDIA_DIR,
          error: mediaErr,
        });
      }

      const syncedToFirestore = Boolean(req.body?.syncedToFirestore);
      const nextRecord: CatalogOverlayRecord = {
        product: promotedProduct,
        updatedAtMs: Date.now(),
        syncedToFirestore,
      };

      const idx = catalogStore.records.findIndex((r) => r.product.id === sanitizedProduct.id);
      if (idx >= 0) {
        catalogStore.records[idx] = nextRecord;
      } else {
        catalogStore.records.unshift(nextRecord);
      }
      catalogStore.deletedIds = catalogStore.deletedIds.filter((id) => id !== sanitizedProduct.id);

      const writeResult = saveCatalogStoreWithDetails(catalogStore);
      if (!writeResult.ok) {
        if (syncedToFirestore && IS_EPHEMERAL_RUNTIME_FS) {
          res.status(200).json({
            success: true,
            record: nextRecord,
            persistence: 'firestore_only',
            warning: `Server ephemeral mirror skipped (${writeResult.code || 'WRITE_FAILED'}). Product is persisted in Firestore.`,
          });
          return;
        }
        const reason = writeResult.code ? ` (${writeResult.code})` : '';
        res.status(500).json({
          success: false,
          code: writeResult.code || 'CATALOG_DISK_WRITE_FAILED',
          error: `Failed to write catalog product to server storage${reason}: ${writeResult.error || 'Unknown filesystem error.'}`,
        });
        return;
      }

      res.status(200).json({
        success: true,
        record: nextRecord,
        persistence: IS_EPHEMERAL_RUNTIME_FS ? 'ephemeral' : 'disk',
      });
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || 'CATALOG_SAVE_INTERNAL_ERROR')
          : 'CATALOG_SAVE_INTERNAL_ERROR';
      const detail =
        err instanceof Error ? err.message : 'Unexpected server error while saving product.';
      console.error('[CatalogSave] Unhandled error saving catalog product:', {
        productId: rawParamId || 'unknown',
        code,
        isEphemeralFs: IS_EPHEMERAL_RUNTIME_FS,
        error: err,
      });
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          code,
          error: `Unable to save product (${code}): ${detail}`,
        });
      }
    }
  };

  const handleDeleteCatalogProduct = (req: Request, res: Response) => {
    const session = (req as Request & { adminSession?: AdminSessionPayload }).adminSession;
    if (!session || session.role !== 'super_admin') {
      res.status(403).json({
        success: false,
        error: 'Only Super Admin users with Full Stock permission can delete catalog products.',
      });
      return;
    }

    const rawParamId =
      typeof req.params.id === 'string' && req.params.id.trim()
        ? req.params.id.trim()
        : typeof req.body?.id === 'string' && req.body.id.trim()
        ? req.body.id.trim()
        : typeof req.body?.productId === 'string'
        ? req.body.productId.trim()
        : '';
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(rawParamId)) {
      res.status(400).json({
        success: false,
        error: 'Invalid product ID format.',
      });
      return;
    }

    catalogStore.records = catalogStore.records.filter((r) => r.product.id !== rawParamId);
    if (!catalogStore.deletedIds.includes(rawParamId)) {
      catalogStore.deletedIds.unshift(rawParamId);
    }

    if (!saveCatalogStore(catalogStore)) {
      res.status(500).json({
        success: false,
        error: 'Failed to persist catalog product deletion to server disk storage.',
      });
      return;
    }

    res.status(200).json({
      success: true,
      deletedId: rawParamId,
    });
  };

  app.post('/api/catalog/products/save', requireAdminAuth, handleSaveCatalogProduct);
  app.post('/api/catalog/products/delete', requireAdminAuth, handleDeleteCatalogProduct);
  app.post('/api/catalog/products/:id/delete', requireAdminAuth, handleDeleteCatalogProduct);
  app.post('/api/catalog/products/:id', requireAdminAuth, handleSaveCatalogProduct);
  app.put('/api/catalog/products/:id', requireAdminAuth, handleSaveCatalogProduct);
  app.delete('/api/catalog/products/:id', requireAdminAuth, handleDeleteCatalogProduct);

  // =========================================================================
  // 3c. AUTOMATED DYNAMIC PRODUCT SEO META & OG IMAGE ENDPOINTS
  // =========================================================================

  const resolvePublicOrigin = (req: Request): string => {
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl && /^https?:\/\//i.test(envUrl)) {
      return envUrl.replace(/\/+$/, '');
    }
    const forwardedProto = req.headers['x-forwarded-proto'];
    const proto =
      typeof forwardedProto === 'string' && forwardedProto.trim()
        ? forwardedProto.split(',')[0].trim()
        : req.protocol || 'http';
    const host = req.get('host') || `localhost:${SERVER_PORT}`;
    return `${proto}://${host}`;
  };

  const decodeFirestoreValue = (raw: unknown): unknown => {
    if (!raw || typeof raw !== 'object') return undefined;
    const obj = raw as Record<string, unknown>;
    if ('stringValue' in obj) return obj.stringValue;
    if ('booleanValue' in obj) return obj.booleanValue;
    if ('integerValue' in obj) return Number(obj.integerValue);
    if ('doubleValue' in obj) return Number(obj.doubleValue);
    if ('nullValue' in obj) return null;
    if ('arrayValue' in obj) {
      const vals = (obj.arrayValue as { values?: unknown[] } | undefined)?.values;
      return Array.isArray(vals) ? vals.map(decodeFirestoreValue) : [];
    }
    if ('mapValue' in obj) {
      const fields = (obj.mapValue as { fields?: Record<string, unknown> } | undefined)?.fields;
      if (!fields) return {};
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(fields)) {
        out[k] = decodeFirestoreValue(v);
      }
      return out;
    }
    return undefined;
  };

  const fetchFirestoreProductForSeo = async (productId: string): Promise<Product | undefined> => {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(productId)) return undefined;
    const projectId = resolveFirebaseProjectId();
    const databaseId = resolveFirebaseDatabaseId();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    try {
      const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/products/${encodeURIComponent(productId)}`;
      const res = await fetch(endpoint, { signal: controller.signal });
      if (!res.ok) return undefined;
      const doc = (await res.json()) as { fields?: Record<string, unknown> };
      if (!doc?.fields) return undefined;
      const decoded: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(doc.fields)) {
        decoded[k] = decodeFirestoreValue(v);
      }
      if (decoded.isPublished === false) return undefined;
      return {
        ...(decoded as unknown as Product),
        id: typeof decoded.id === 'string' && decoded.id ? decoded.id : productId,
        images: Array.isArray(decoded.images) ? (decoded.images as string[]) : [],
        specifications: Array.isArray(decoded.specifications)
          ? (decoded.specifications as Product['specifications'])
          : [],
      };
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };

  const findCatalogProductForSeo = async (idOrSku: string): Promise<Product | undefined> => {
    const rawClean = idOrSku.trim();
    if (!rawClean) return undefined;
    const clean = resolveCatalogProductAliasId(rawClean);
    const lower = clean.toLowerCase();
    const deletedSet = new Set(catalogStore.deletedIds);

    const serverHit = catalogStore.records.find(
      (r) =>
        !deletedSet.has(r.product.id) &&
        r.product.isPublished !== false &&
        (r.product.id === clean || r.product.sku.toLowerCase() === lower)
    );
    if (serverHit) return serverHit.product;

    const initialHit = INITIAL_PRODUCTS.find(
      (p) =>
        !deletedSet.has(p.id) &&
        p.isPublished !== false &&
        (p.id === clean || p.sku.toLowerCase() === lower)
    );
    if (initialHit) return initialHit;

    if (!deletedSet.has(clean)) {
      return await fetchFirestoreProductForSeo(clean);
    }
    return undefined;
  };

  const buildServerCatalogSnapshot = (): Product[] => {
    const deletedSet = new Set(catalogStore.deletedIds);
    const byId = new Map<string, Product>();
    for (const p of INITIAL_PRODUCTS) {
      if (!deletedSet.has(p.id)) {
        byId.set(p.id, p);
      }
    }
    for (const rec of catalogStore.records) {
      if (!deletedSet.has(rec.product.id)) {
        byId.set(rec.product.id, rec.product);
      }
    }
    return Array.from(byId.values());
  };

  const buildServerProductSeoBundle = (
    req: Request,
    product: Product,
    options?: {
      variantId?: string | null;
      color?: string | null;
      lang?: Language;
    }
  ) => {
    const origin = resolvePublicOrigin(req);
    const lang: Language = options?.lang === 'ar' ? 'ar' : 'en';
    const storeName = INITIAL_STORE_SETTINGS.storeName || 'ON ALAA STORE';
    const logoUrl = INITIAL_STORE_SETTINGS.logoUrl || '/on-alaa-store-profile.png';
    const allProducts = buildServerCatalogSnapshot();
    const mergedProducts = allProducts.some((p) => p.id === product.id)
      ? allProducts
      : [product, ...allProducts];

    const seo = buildRouteSeoMetadata({
      currentView: 'product-detail',
      activeProduct: product,
      selectedVariantId: options?.variantId || null,
      selectedColor: options?.color || null,
      products: mergedProducts,
      categories: INITIAL_CATEGORIES,
      brands: INITIAL_BRANDS,
      lang,
      storeName,
      logoUrl,
      origin,
      pathname: `/product/${encodeURIComponent(product.id)}`,
    });

    const schema = buildStructuredDataGraph({
      currentView: 'product-detail',
      activeProduct: product,
      selectedVariantId: options?.variantId || null,
      selectedColor: options?.color || null,
      products: mergedProducts,
      categories: INITIAL_CATEGORIES,
      lang,
      storeSettings: INITIAL_STORE_SETTINGS,
      origin,
      metaDescription: seo.metaDescription,
      canonicalUrl: seo.canonicalUrl,
      logoUrl,
    });

    return { seo, schema, lang, storeName, origin };
  };

  app.get('/api/seo/og-image/:id', async (req: Request, res: Response) => {
    const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const variantId = typeof req.query.variant === 'string' ? req.query.variant.trim() : undefined;
    const lang: Language = req.query.lang === 'ar' ? 'ar' : 'en';

    const product = await findCatalogProductForSeo(rawId);
    if (!product) {
      const fallbackSvg = generateProductOgSvgCard(
        {
          ...INITIAL_PRODUCTS[0],
          id: rawId || 'store-product',
          name: INITIAL_STORE_SETTINGS.storeName || 'ON ALAA STORE',
          brand: 'Authorized Tech',
          category: 'Electronics',
          price: 0,
          originalPrice: 0,
          stock: 1,
          sku: '',
          description: 'Authentic smartphones, laptops, chargers, and audio gear in Lebanon.',
        },
        INITIAL_STORE_SETTINGS.storeName || 'ON ALAA STORE',
        lang
      );
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(fallbackSvg);
      return;
    }

    const activeVariant =
      variantId && Array.isArray(product.variants)
        ? product.variants.find((v) => v.id === variantId)
        : undefined;

    // 1. If product has an inline data:image URI, serve decoded binary bytes cleanly
    const inlineImage = extractInlineProductDataImage(product, activeVariant);
    if (inlineImage) {
      res.setHeader('Content-Type', inlineImage.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(inlineImage.buffer);
      return;
    }

    // 2. If product already has a local media path under /api/catalog/media/ or public/, serve the file directly
    const origin = resolvePublicOrigin(req);
    const resolvedImages = collectProductSchemaImages(product, origin);
    const firstNonData =
      (activeVariant?.image && !activeVariant.image.startsWith('data:')
        ? activeVariant.image
        : undefined) || resolvedImages[0];

    if (firstNonData && firstNonData.includes('/api/catalog/media/')) {
      const mediaFile = firstNonData.split('/api/catalog/media/').pop()?.split('?')[0] || '';
      const resolved = resolveExistingCatalogMediaPath(CATALOG_MEDIA_DIR, mediaFile);
      if (resolved && fs.existsSync(resolved.filePath)) {
        res.setHeader('Content-Type', resolved.mimeType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.sendFile(resolved.filePath);
        return;
      }
    }

    if (firstNonData) {
      let localRelPath = firstNonData;
      if (localRelPath.startsWith(origin)) {
        localRelPath = localRelPath.slice(origin.length);
      }
      if (localRelPath.startsWith('/') && !localRelPath.includes('..') && !localRelPath.includes('/api/seo/og-image/')) {
        const publicRoot = path.resolve(process.cwd(), 'public');
        const candidatePath = path.resolve(publicRoot, localRelPath.replace(/^\/+/, '').split('?')[0]);
        if (candidatePath.startsWith(publicRoot + path.sep) && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.sendFile(candidatePath);
          return;
        }
      }
    }

    // 3. Otherwise generate a high-contrast 1200x630 branded SVG social card for this product
    const svgCard = generateProductOgSvgCard(
      product,
      INITIAL_STORE_SETTINGS.storeName || 'ON ALAA STORE',
      lang,
      activeVariant
    );
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(svgCard);
  });

  app.get('/api/seo/product-meta/:id', async (req: Request, res: Response) => {
    const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const product = await findCatalogProductForSeo(rawId);
    if (!product) {
      res.status(404).json({ success: false, error: 'Product not found for SEO generation.' });
      return;
    }

    const variantId = typeof req.query.variant === 'string' ? req.query.variant.trim() : null;
    const color = typeof req.query.color === 'string' ? req.query.color.trim() : null;
    const lang: Language = req.query.lang === 'ar' ? 'ar' : 'en';

    const bundle = buildServerProductSeoBundle(req, product, { variantId, color, lang });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      product: {
        id: product.id,
        name: product.name,
        sku: product.sku,
        brand: product.brand,
        category: product.category,
        price: product.price,
      },
      seo: bundle.seo,
      schema: bundle.schema,
    });
  });

  // Health and System Status Endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'healthy',
      store: 'ON ALAA STORE',
      version: '2027.1.0',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      database: resolveFirebaseDatabaseId(),
      instagramHandle: '@onalaastore.lb',
    });
  });

  // Unmatched /api/* routes always return JSON 404 rather than HTML SPA fallback
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ success: false, error: 'API route not found' });
  });

  const renderDynamicSeoHtmlForRequest = async (req: Request, rawHtml: string): Promise<string> => {
    const searchIndex = req.originalUrl.indexOf('?');
    const searchStr = searchIndex >= 0 ? req.originalUrl.slice(searchIndex) : '';
    const parsedRoute = parseDynamicNavigationLocation({
      pathname: req.path,
      search: searchStr,
    });
    const deepLink = parseProductDeepLink({
      pathname: req.path,
      search: searchStr,
    });

    if (deepLink.productId || parsedRoute.view === 'product-detail') {
      const targetId = deepLink.productId || parsedRoute.productId;
      if (!targetId) return rawHtml;
      const product = await findCatalogProductForSeo(targetId);
      if (!product) {
        return rawHtml;
      }
      const bundle = buildServerProductSeoBundle(req, product, {
        variantId: deepLink.variantId || parsedRoute.variantId,
        color: deepLink.color || parsedRoute.color,
        lang: deepLink.lang || parsedRoute.lang,
      });
      return injectRouteSeoIntoHtml(
        rawHtml,
        bundle.seo,
        bundle.schema,
        bundle.storeName,
        bundle.lang
      );
    }

    const origin = resolvePublicOrigin(req);
    const lang: Language = parsedRoute.lang === 'ar' ? 'ar' : 'en';
    const storeName = INITIAL_STORE_SETTINGS.storeName || 'ON ALAA STORE';
    const logoUrl = INITIAL_STORE_SETTINGS.logoUrl || '/on-alaa-store-profile.png';
    const allProducts = buildServerCatalogSnapshot();
    const activeCategory = parsedRoute.categorySlug
      ? INITIAL_CATEGORIES.find(
          (c) => c.slug.toLowerCase() === parsedRoute.categorySlug!.trim().toLowerCase()
        )
      : undefined;

    const seo = buildRouteSeoMetadata({
      currentView: parsedRoute.view,
      activeCategory,
      selectedCategorySlug: parsedRoute.categorySlug,
      selectedBrandName: parsedRoute.brandName,
      productCollectionPreset: parsedRoute.collectionPreset,
      searchQuery: parsedRoute.searchQuery,
      products: allProducts,
      categories: INITIAL_CATEGORIES,
      brands: INITIAL_BRANDS,
      lang,
      storeName,
      logoUrl,
      origin,
      pathname: req.path,
    });

    const schema = buildStructuredDataGraph({
      currentView: parsedRoute.view,
      products: allProducts,
      categories: INITIAL_CATEGORIES,
      activeCategory,
      selectedBrandName: parsedRoute.brandName,
      lang,
      storeSettings: INITIAL_STORE_SETTINGS,
      origin,
      metaDescription: seo.metaDescription,
      canonicalUrl: seo.canonicalUrl,
      logoUrl,
    });

    return injectRouteSeoIntoHtml(rawHtml, seo, schema, storeName, lang);
  };

  const httpServer = http.createServer(app);

  // =========================================================================
  // 4. VITE DEV MIDDLEWARES OR PRODUCTION STATIC SERVING
  // =========================================================================
  if (options?.attachFrontend !== false) {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const isCloudRun = Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);
      const isHmrDisabled =
        process.env.DISABLE_HMR === 'true' ||
        (isCloudRun && process.env.ENABLE_HMR !== 'true');
      const enableHmr = !isHmrDisabled;
      const hmrProtocol =
        (process.env.HMR_PROTOCOL as 'wss' | 'ws' | undefined) ||
        (isCloudRun ? 'wss' : undefined);
      const hmrClientPort = process.env.HMR_CLIENT_PORT
        ? Number(process.env.HMR_CLIENT_PORT)
        : isCloudRun
          ? 443
          : undefined;

      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: enableHmr ? { overlay: true } : false,
          ws: enableHmr
            ? {
                server: httpServer,
                ...(hmrProtocol ? { protocol: hmrProtocol } : {}),
                ...(hmrClientPort ? { clientPort: hmrClientPort } : {}),
              }
            : false,
        },
        appType: 'spa',
      });

      // Inject route-specific SEO meta, canonical URL, OG tags, and JSON-LD for crawler/direct navigation requests in dev mode
      app.get(
        [
          '/product/:id',
          '/category/:slug',
          '/brand/:name',
          '/products',
          '/categories',
          '/brands',
          '/offers',
          '/videos',
          '/services',
          '/warranty',
          '/track-order',
          '/contact',
          '/wishlist',
          '/cart',
          '/checkout',
          '/order-confirmation',
          '/admin',
          '/admin/*',
          '/3d-showcase',
          '/policy-terms',
          '/policy-privacy',
          '/policy-returns',
          '/policy-delivery',
          '/policy-warranty',
          '/',
        ],
        async (req: Request, res: Response, next: NextFunction) => {
          if (!req.accepts('html')) {
            next();
            return;
          }
          try {
            const indexPath = path.resolve(__dirname, 'index.html');
            const template = fs.readFileSync(indexPath, 'utf-8');
            const transformed = await vite.transformIndexHtml(req.originalUrl, template);
            const seoHtml = await renderDynamicSeoHtmlForRequest(req, transformed);
            res.status(200).set({ 'Content-Type': 'text/html', 'Cache-Control': 'no-cache' }).end(seoHtml);
          } catch (err) {
            vite.ssrFixStacktrace(err as Error);
            next(err);
          }
        }
      );

      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, 'dist');
      const distIndexPath = path.resolve(distDir, 'index.html');

      // Serve hashed assets with aggressive 1-year immutable caching
      app.use(
        '/assets',
        express.static(path.resolve(distDir, 'assets'), {
          maxAge: '1y',
          immutable: true,
        })
      );

      // Serve public static files (logo, favicon, images) with 1-day cache
      app.use(
        express.static(distDir, {
          maxAge: '1d',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );

      app.get('*', async (req: Request, res: Response) => {
        if (!fs.existsSync(distIndexPath)) {
          res.status(503).send('Production build unavailable. Please run npm run build.');
          return;
        }
        const rawHtml = fs.readFileSync(distIndexPath, 'utf-8');
        const seoHtml = await renderDynamicSeoHtmlForRequest(req, rawHtml);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(seoHtml);
      });
    }
  }

  // Final Express error middleware returning JSON for /api/* routes (including rewritten Vercel URLs)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const errObj = err as { status?: unknown; statusCode?: unknown; type?: unknown; code?: unknown };
    console.error('Unhandled server error:', {
      method: req.method,
      path: req.path,
      originalUrl: req.originalUrl,
      type: errObj?.type,
      code: errObj?.code,
      error: err,
    });
    if (res.headersSent) {
      return;
    }
    const isPayloadTooLarge =
      errObj?.type === 'entity.too.large' || errObj?.status === 413 || errObj?.statusCode === 413;
    const isBadJson =
      err instanceof SyntaxError && errObj?.status === 400 && errObj?.type === 'entity.parse.failed';
    const rawStatus =
      typeof errObj?.status === 'number'
        ? errObj.status
        : typeof errObj?.statusCode === 'number'
        ? errObj.statusCode
        : 500;
    const status = isPayloadTooLarge ? 413 : isBadJson ? 400 : rawStatus;
    const isApiRequest =
      req.path.startsWith('/api/') ||
      (req.originalUrl || '').startsWith('/api/') ||
      (req.url || '').startsWith('/api/');

    if (isApiRequest) {
      const code = isPayloadTooLarge
        ? 'PAYLOAD_TOO_LARGE'
        : isBadJson
        ? 'INVALID_JSON_PAYLOAD'
        : typeof errObj?.code === 'string' && errObj.code.trim()
        ? errObj.code.trim()
        : 'INTERNAL_SERVER_ERROR';
      const message = isPayloadTooLarge
        ? 'Request payload exceeds server size limit. Please reduce image sizes or upload fewer images at once.'
        : isBadJson
        ? 'Request body contains malformed JSON.'
        : err instanceof Error && err.message
        ? err.message
        : 'Internal server error.';
      res.status(status).json({
        success: false,
        code,
        error: message,
      });
      return;
    }
    res.status(status).send('Internal server error.');
  });

  return { app, httpServer };
}

function isDirectMainModule(): boolean {
  try {
    const argvEntry = process.argv[1];
    if (!argvEntry) return false;
    const resolvedEntry = path.resolve(argvEntry);
    const resolvedSelf = path.resolve(__filename);
    return (
      resolvedEntry === resolvedSelf ||
      resolvedEntry === resolvedSelf.replace(/\.ts$/, '.js')
    );
  } catch {
    return false;
  }
}

if (isDirectMainModule() && !process.env.VERCEL) {
  createServerApp({ attachFrontend: true })
    .then(({ httpServer }) => {
      httpServer.listen(SERVER_PORT, '0.0.0.0', () => {
        console.log(`🚀 ON ALAA STORE Server running on http://0.0.0.0:${SERVER_PORT}`);
      });
    })
    .catch((err) => {
      console.error('Fatal server startup error:', err);
      process.exit(1);
    });
}
