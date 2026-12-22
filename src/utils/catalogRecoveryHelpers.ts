import fs from 'node:fs';
import path from 'node:path';
import type { Product } from '../types';
import {
  CATALOG_PRODUCT_ID_ALIASES,
  resolveCatalogProductAliasId,
  type CatalogOverlayRecord,
} from './catalogMergeHelpers';
import { DEFAULT_FULL_RES_FALLBACK_IMAGE } from './imageResolutionHelpers';

export { CATALOG_PRODUCT_ID_ALIASES, resolveCatalogProductAliasId };

export interface CatalogMediaFileItem {
  fileName: string;
  url: string;
  sizeBytes: number;
  uploadedAtMs: number;
  mimeType: string;
  source?: 'media' | 'attachment';
  kind?: 'image' | 'file';
  displayName?: string;
}

const MIN_REAL_MEDIA_BYTES = 500;
const MEDIA_FILENAME_PATTERN = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i;
const ATTACHMENT_FILENAME_PATTERN = /^[a-zA-Z0-9._-]+$/;

const ATTACHMENT_EXT_TO_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.zip': 'application/zip',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function getMimeTypeFromFilename(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  return ATTACHMENT_EXT_TO_MIME[ext] || 'image/jpeg';
}

function extractUploadTimestampFromFilename(fileName: string, fallbackMs: number): number {
  const match = fileName.match(/^prod-(?:img|att)-(\d{10,16})-/i);
  if (!match) return fallbackMs;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackMs;
}

function extractAttachmentDisplayName(fileName: string): string {
  const stripped = fileName.replace(/^prod-att-\d{10,16}-[a-f0-9]+-/i, '');
  return stripped || fileName;
}

/**
 * Lists valid user-uploaded catalog media assets from `mediaDir`, filtering out
 * tiny test fixtures (<=500B) and returning entries sorted newest-first.
 */
export function listCatalogMediaFiles(mediaDir: string): CatalogMediaFileItem[] {
  if (!mediaDir || !fs.existsSync(mediaDir)) {
    return [];
  }

  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(mediaDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const items: CatalogMediaFileItem[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !MEDIA_FILENAME_PATTERN.test(entry.name)) {
      continue;
    }
    const fullPath = path.join(mediaDir, entry.name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      continue;
    }
    if (stat.size <= MIN_REAL_MEDIA_BYTES) {
      continue;
    }
    items.push({
      fileName: entry.name,
      url: `/api/catalog/media/${entry.name}`,
      sizeBytes: stat.size,
      uploadedAtMs: extractUploadTimestampFromFilename(entry.name, Math.round(stat.mtimeMs)),
      mimeType: getMimeTypeFromFilename(entry.name),
      source: 'media',
      kind: 'image',
    });
  }

  return items.sort((a, b) => b.uploadedAtMs - a.uploadedAtMs);
}

/**
 * Lists valid user-uploaded files (images and documents) from `attachmentsDir`,
 * filtering out hidden/unsafe names, unsupported extensions, and tiny test fixtures (<=500B),
 * returning entries sorted newest-first.
 */
export function listCatalogAttachmentFiles(attachmentsDir: string): CatalogMediaFileItem[] {
  if (!attachmentsDir || !fs.existsSync(attachmentsDir)) {
    return [];
  }

  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(attachmentsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const items: CatalogMediaFileItem[] = [];
  for (const entry of entries) {
    if (
      !entry.isFile() ||
      entry.name.startsWith('.') ||
      entry.name.includes('..') ||
      !ATTACHMENT_FILENAME_PATTERN.test(entry.name)
    ) {
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    const mimeType = ATTACHMENT_EXT_TO_MIME[ext];
    if (!mimeType) {
      continue;
    }
    const fullPath = path.join(attachmentsDir, entry.name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      continue;
    }
    if (stat.size <= MIN_REAL_MEDIA_BYTES) {
      continue;
    }
    const isImage = mimeType.startsWith('image/');
    items.push({
      fileName: entry.name,
      url: `/api/catalog/attachments/${entry.name}`,
      sizeBytes: stat.size,
      uploadedAtMs: extractUploadTimestampFromFilename(entry.name, Math.round(stat.mtimeMs)),
      mimeType,
      source: 'attachment',
      kind: isImage ? 'image' : 'file',
      displayName: extractAttachmentDisplayName(entry.name),
    });
  }

  return items.sort((a, b) => b.uploadedAtMs - a.uploadedAtMs);
}

interface RecoveryProductDefinition {
  product: Product;
  updatedAtMs: number;
  mergeMediaIntoCloud?: boolean;
}

const RECOVERED_DISK_CATALOG_DEFINITIONS: RecoveryProductDefinition[] = [
  // Existing Firestore products whose uploaded photos were wiped or retained fallback URLs
  {
    updatedAtMs: 1796118998987,
    mergeMediaIntoCloud: true,
    product: {
      id: 'prod-oppo-reno12-pro',
      name: 'Airo Crossbody Bag - Black',
      nameAr: 'حقيبة كتف أيرو كروس بودي - أسود',
      brand: 'Green Lion',
      category: 'Bags & Cases',
      sku: 'OAA-5215',
      originalPrice: 35,
      price: 27,
      stock: 5,
      images: ['/api/catalog/media/prod-img-1796118998987-6cc13c97a26d.jpg'],
      colorImages: {
        Black: '/api/catalog/media/prod-img-1796118998987-6cc13c97a26d.jpg',
      },
      colors: ['Black'],
      description:
        'Green Lion Airo crossbody bag in classic textured black with quick-access front zip pocket and adjustable strap.',
      specifications: [
        { label: 'Brand', value: 'Green Lion' },
        { label: 'Color', value: 'Black' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-12-01',
    },
  },
  {
    updatedAtMs: 1796116718290,
    mergeMediaIntoCloud: true,
    product: {
      id: 'prod-1795016550263',
      name: 'Linz OWS Earbuds - Black',
      nameAr: 'سماعات لينز أوبن إير اللاسلكية - أسود',
      brand: 'Green Lion',
      category: 'AirPods & Wireless Earbuds',
      sku: 'GNLINZOWS4BK',
      originalPrice: 35,
      price: 27,
      stock: 5,
      images: [
        '/api/catalog/media/prod-img-1796116718287-54a3f276284e.webp',
        '/api/catalog/media/prod-img-1796116718289-372963917745.webp',
        '/api/catalog/media/prod-img-1796116718289-c5882c30156b.webp',
        '/api/catalog/media/prod-img-1796116718289-c5a0cc0762d6.webp',
        '/api/catalog/media/prod-img-1796116718290-ec2e37430b1a.webp',
      ],
      colorImages: {
        Black: '/api/catalog/media/prod-img-1796116718287-54a3f276284e.webp',
      },
      colors: ['Black'],
      description:
        'Green Lion Linz OWS4 Open Wearable Stereo wireless earbuds with ergonomic hook fit, crisp ENC calls, and compact charging case.',
      specifications: [
        { label: 'Model', value: 'GNLINZOWS4BK' },
        { label: 'Type', value: 'Open Wearable Stereo (OWS)' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-12-01',
    },
  },
  {
    updatedAtMs: 1796116654464,
    mergeMediaIntoCloud: true,
    product: {
      id: 'prod-1795017047152',
      name: 'Linz OWS Earbuds - White',
      nameAr: 'سماعات لينز أوبن إير اللاسلكية - أبيض',
      brand: 'Green Lion',
      category: 'AirPods & Wireless Earbuds',
      sku: 'GNLINZOWS4WH',
      originalPrice: 35,
      price: 27,
      stock: 5,
      images: ['/api/catalog/media/prod-img-1796116654464-b00ade6b1c1f.png'],
      colorImages: {
        White: '/api/catalog/media/prod-img-1796116654464-b00ade6b1c1f.png',
      },
      colors: ['White'],
      description:
        'Green Lion Linz OWS4 Open Wearable Stereo wireless earbuds in clean white with digital battery indicator case.',
      specifications: [
        { label: 'Model', value: 'GNLINZOWS4WH' },
        { label: 'Type', value: 'Open Wearable Stereo (OWS)' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-12-01',
    },
  },
  {
    updatedAtMs: 1796116122327,
    mergeMediaIntoCloud: true,
    product: {
      id: 'prod-1795438698720',
      name: '9 IN 1 HUB DOCKING STATION',
      nameAr: 'محطة توصيل وهب 9 في 1 مع شحن لاسلكي ماغ سيف',
      brand: 'Green Lion',
      category: 'Computers & Gaming',
      sku: 'GN9IN1HUB',
      originalPrice: 55,
      price: 45,
      stock: 5,
      images: ['/api/catalog/media/prod-img-1796116122327-8070985dffe3.jpg'],
      description:
        'Green Lion 9-in-1 magnetic cube docking station featuring USB 3.0, SD/TF card readers, HDMI output, PD pass-through, and MagSafe wireless pad.',
      specifications: [
        { label: 'Ports', value: '9-in-1 USB-C / USB 3.0 / SD / TF / HDMI / PD' },
        { label: 'Brand', value: 'Green Lion' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-12-01',
    },
  },
  // Admin-added products reconstructed from activity logs + surviving .catalog_media files
  {
    updatedAtMs: 1796118386013,
    product: {
      id: 'prod-1796118386013',
      name: 'Green Lion Laptop Backpack - Black',
      nameAr: 'حقيبة ظهر للابتوب غرين ليون - أسود',
      brand: 'Green Lion',
      category: 'Bags & Cases',
      sku: 'GN-BPK-BLK',
      originalPrice: 49,
      price: 39,
      discountPercentage: 20,
      stock: 8,
      lowStockThreshold: 3,
      images: ['/api/catalog/media/prod-img-1796118386013-e815c673206d.webp'],
      colorImages: {
        Black: '/api/catalog/media/prod-img-1796118386013-e815c673206d.webp',
      },
      colors: ['Black'],
      description:
        'Water-resistant Green Lion commuter laptop backpack with padded sleeve, organized tech pockets, and ergonomic breathable straps.',
      descriptionAr:
        'حقيبة ظهر مقاومة للماء من غرين ليون مخصصة لأجهزة اللابتوب مع جيوب منظمة وحماية مبطنة.',
      specifications: [
        { label: 'Compatibility', value: 'Up to 16-inch Laptops' },
        { label: 'Material', value: 'Water-Resistant Fabric' },
        { label: 'Color', value: 'Black' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isFeatured: true,
      isNewArrival: true,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-12-01',
    },
  },
  {
    updatedAtMs: 1796116925447,
    product: {
      id: 'prod-1796116866349',
      name: 'Yesido Portable Car Air Pump 150PSI',
      nameAr: 'منفاخ هواء رقمي للسيارة يسيدو 150PSI محمول',
      brand: 'YESIDO',
      category: 'Car Accessories',
      sku: 'YESIDO-AIR-150',
      originalPrice: 52,
      price: 42,
      discountPercentage: 19,
      stock: 10,
      lowStockThreshold: 3,
      images: [
        '/api/catalog/media/prod-img-1796116866349-516c68156eed.jpg',
        '/api/catalog/media/prod-img-1796116907549-75e33343debe.jpg',
        '/api/catalog/media/prod-img-1796116912123-4980f3cdc4c3.jpg',
        '/api/catalog/media/prod-img-1796116925447-33adb082bd93.jpg',
      ],
      description:
        'Cordless Yesido 150PSI portable digital air compressor with dual LED pressure display, auto shut-off presets, USB emergency power bank output, and built-in flashlight.',
      descriptionAr:
        'منفاخ هواء لاسلكي محمول من يسيدو بضغط يصل إلى 150PSI مع شاشة رقمية وإيقاف تلقائي وكشاف طوارئ.',
      specifications: [
        { label: 'Max Pressure', value: '150 PSI' },
        { label: 'Display', value: 'Dual Digital PSI / Bar Screen' },
        { label: 'Extras', value: 'Emergency LED Light & Power Bank' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isFeatured: true,
      isNewArrival: true,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-12-01',
    },
  },
  {
    updatedAtMs: 1796116263164,
    product: {
      id: 'prod-1796116256269',
      name: 'Porodo Gaming L-Shaped RGB Desk',
      nameAr: 'طاولة ألعاب بورودو حرف L مع إضاءة RGB',
      brand: 'Porodo',
      category: 'Computers & Gaming',
      sku: 'PORODO-RGB-DESK',
      originalPrice: 199,
      price: 165,
      discountPercentage: 17,
      stock: 5,
      lowStockThreshold: 2,
      images: [
        '/api/catalog/media/prod-img-1796116256269-db43e4462c8b.webp',
        '/api/catalog/media/prod-img-1796116263164-78e206ff69b5.webp',
      ],
      description:
        'Porodo Gaming ergonomic L-shaped corner RGB gaming desk with carbon-fiber texture surface, cable management grommets, headset hook, and cup holder.',
      descriptionAr:
        'طاولة ألعاب احترافية من بورودو بتصميم حرف L مع إضاءة RGB وسطح كربون فايبر وحامل سماعات وكوب.',
      specifications: [
        { label: 'Design', value: 'L-Shaped Corner Gaming Desk' },
        { label: 'Lighting', value: 'Integrated RGB Edge Lighting' },
        { label: 'Accessories', value: 'Cup Holder & Headset Hook Included' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isFeatured: true,
      isNewArrival: true,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-12-01',
    },
  },
  {
    updatedAtMs: 1796116068443,
    product: {
      id: 'prod-1796039827971',
      name: 'ACEFAST A135 DIGITAL ADAPTER',
      nameAr: 'شاحن جداري رقمي ACEFAST A135 بقوة 40 واط',
      brand: 'ACEFAST',
      category: 'Chargers & Adapters',
      sku: 'ACEFAST-A135',
      originalPrice: 28,
      price: 22,
      discountPercentage: 21,
      stock: 12,
      lowStockThreshold: 3,
      images: ['/api/catalog/media/prod-img-1796116068443-b5e0b0d421c9.png'],
      description:
        'ACEFAST A135 GaN dual USB-C PD 40W fast charger featuring a live digital wattage LED readout and smart thermal protection.',
      descriptionAr:
        'شاحن ACEFAST A135 بتقنية GaN ومنفذي Type-C بقدرة 40 واط مع شاشة رقمية لعرض قوة الشحن.',
      specifications: [
        { label: 'Power Output', value: '40W GaN Fast Charging' },
        { label: 'Ports', value: 'Dual USB-C PD' },
        { label: 'Display', value: 'Real-Time Digital Wattage Display' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isFeatured: true,
      isNewArrival: true,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-12-01',
    },
  },
  {
    updatedAtMs: 1796115845997,
    product: {
      id: 'prod-1796062893159',
      name: 'YESIDO DS38 WIRELESS CHARGER',
      nameAr: 'شاحن لاسلكي مغناطيسي YESIDO DS38 ثلاثي في واحد',
      brand: 'YESIDO',
      category: 'Chargers & Adapters',
      sku: 'YESIDO-DS38',
      originalPrice: 45,
      price: 35,
      discountPercentage: 22,
      stock: 10,
      lowStockThreshold: 3,
      images: [
        '/api/catalog/media/prod-img-1796115839951-ae3934293fe3.webp',
        '/api/catalog/media/prod-img-1796115845997-f59784552517.webp',
      ],
      description:
        'YESIDO DS38 3-in-1 magnetic wireless charging station for iPhone MagSafe, Apple Watch, and AirPods with ambient desk clock lighting.',
      descriptionAr:
        'قاعدة شحن لاسلكي مغناطيسية من يسيدو DS38 لشحن الهاتف والساعة والسماعات في آنٍ واحد.',
      specifications: [
        { label: 'Charging', value: '3-in-1 MagSafe Phone + Watch + Earbuds' },
        { label: 'Model', value: 'DS38' },
        { label: 'Brand', value: 'YESIDO' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isFeatured: true,
      isNewArrival: true,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-12-01',
    },
  },
  {
    updatedAtMs: 1796115832307,
    product: {
      id: 'prod-1796064045298',
      name: 'YESIDO DS37 WIRELESS CHARGER',
      nameAr: 'شاحن لاسلكي متعدد الوظائف ومكبر صوت YESIDO DS37',
      brand: 'YESIDO',
      category: 'Chargers & Adapters',
      sku: 'YESIDO-DS37',
      originalPrice: 60,
      price: 49,
      discountPercentage: 18,
      stock: 8,
      lowStockThreshold: 3,
      images: ['/api/catalog/media/prod-img-1796115832307-453a612e0f7e.webp'],
      description:
        'YESIDO DS37 all-in-one wireless charging stand, Bluetooth Hi-Fi speaker, ambient LED light, and dual wireless microphones.',
      descriptionAr:
        'منصة شحن لاسلكي متكاملة من يسيدو DS37 مع مكبر صوت بلوتوث وإضاءة ومايكروفون مزدوج.',
      specifications: [
        { label: 'Functions', value: 'Wireless Charger + Bluetooth Speaker + Dual Mic' },
        { label: 'Model', value: 'DS37' },
        { label: 'Brand', value: 'YESIDO' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isFeatured: true,
      isNewArrival: true,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-12-01',
    },
  },
  {
    updatedAtMs: 1796040593608,
    product: {
      id: 'prod-1795977624942',
      name: 'ACEFAST S5 LUGGAGE TRACKER',
      nameAr: 'جهاز تتبع الأمتعة والأغراض الذكي ACEFAST S5',
      brand: 'ACEFAST',
      category: 'Other Electronics',
      sku: 'ACEFAST-S5',
      originalPrice: 25,
      price: 19,
      discountPercentage: 24,
      stock: 15,
      lowStockThreshold: 3,
      images: [
        '/api/catalog/media/prod-img-1796040558519-c360b117e0af.jpg',
        '/api/catalog/media/prod-img-1796040593608-00686271b418.jpg',
      ],
      description:
        'ACEFAST S5 compact smart luggage and key finder compatible with global Find My positioning alerts and replaceable long-life battery.',
      descriptionAr:
        'جهاز تتبع ذكي للأمتعة والمفاتيح من ACEFAST بتصميم مدمج وتنبيه صوتي وعمر بطارية طويل.',
      specifications: [
        { label: 'Model', value: 'ACEFAST S5' },
        { label: 'Usage', value: 'Luggage, Keys, Backpacks & Pets' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isFeatured: true,
      isNewArrival: true,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-11-30',
    },
  },
  {
    updatedAtMs: 1796038398835,
    product: {
      id: 'prod-1795958017209',
      name: 'Samsung Galaxy S26 Ultra',
      nameAr: 'سامسونج جالاكسي S26 ألترا',
      brand: 'Samsung',
      category: 'Phones',
      sku: 'OAA-S26U',
      originalPrice: 100,
      price: 89,
      discountPercentage: 11,
      stock: 15,
      lowStockThreshold: 3,
      images: ['/api/catalog/media/prod-img-1796038398835-2b6fea5d9347.webp'],
      description:
        'Samsung Galaxy S26 Ultra flagship design with Dynamic AMOLED 2X display, integrated S Pen, and pro-grade multi-lens camera system.',
      descriptionAr:
        'هاتف سامسونج جالاكسي S26 ألترا بشاشة ديناميك أموليد وقلم S Pen ونظام كاميرات احترافي.',
      specifications: [
        { label: 'Storage', value: '128GB' },
        { label: 'RAM', value: '8GB' },
        { label: 'Warranty', value: '12 Months Store Warranty' },
      ],
      warrantyMonths: 12,
      isFeatured: true,
      isNewArrival: true,
      isPublished: true,
      rating: 5,
      reviewCount: 0,
      createdAt: '2026-11-29',
    },
  },
];

function urlExistsInDiskMedia(url: string, diskFileUrls: Set<string>): boolean {
  return diskFileUrls.has(url.trim());
}

function hasOnlyEmptyOrFallbackImages(images: unknown): boolean {
  if (!Array.isArray(images) || images.length === 0) return true;
  return images.every(
    (img) =>
      typeof img !== 'string' ||
      !img.trim() ||
      img.trim() === DEFAULT_FULL_RES_FALLBACK_IMAGE
  );
}

/**
 * Reconciles a server catalog store with surviving real image files on disk inside `mediaDir`:
 * - Ignores deleted IDs.
 * - Only links `/api/catalog/media/<file>` URLs whose files exist (>500B) in `mediaDir`.
 * - Idempotent across restarts; preserves any user edits already saved in `.catalog_products.json`.
 */
export function reconcileCatalogStoreWithDiskMedia(
  store: { records: CatalogOverlayRecord[]; deletedIds: string[] },
  mediaDir: string
): { changed: boolean; addedIds: string[]; repairedIds: string[] } {
  if (!store || !Array.isArray(store.records)) {
    return { changed: false, addedIds: [], repairedIds: [] };
  }

  const availableFiles = listCatalogMediaFiles(mediaDir);
  if (availableFiles.length === 0) {
    return { changed: false, addedIds: [], repairedIds: [] };
  }

  const diskUrlSet = new Set(availableFiles.map((f) => f.url));
  const deletedSet = new Set(
    (store.deletedIds || []).map((id) => resolveCatalogProductAliasId(id))
  );
  const existingById = new Map<string, CatalogOverlayRecord>(
    store.records
      .filter((r) => r?.product?.id)
      .map((r) => [r.product.id, r])
  );

  const addedIds: string[] = [];
  const repairedIds: string[] = [];

  for (const def of RECOVERED_DISK_CATALOG_DEFINITIONS) {
    const productId = def.product.id;
    if (deletedSet.has(productId)) continue;

    const validDiskImages = def.product.images.filter((url) =>
      urlExistsInDiskMedia(url, diskUrlSet)
    );
    if (validDiskImages.length === 0) continue;

    const validColorImages: Record<string, string> | undefined = def.product.colorImages
      ? Object.fromEntries(
          Object.entries(def.product.colorImages).filter(([, url]) =>
            urlExistsInDiskMedia(url, diskUrlSet)
          )
        )
      : undefined;

    const existingRecord = existingById.get(productId);
    if (!existingRecord) {
      const recoveredProduct: Product = {
        ...def.product,
        images: validDiskImages,
        ...(validColorImages && Object.keys(validColorImages).length > 0
          ? { colorImages: validColorImages }
          : {}),
      };
      const newRecord: CatalogOverlayRecord = {
        product: recoveredProduct,
        updatedAtMs: def.updatedAtMs,
        syncedToFirestore: Boolean(def.mergeMediaIntoCloud),
        ...(def.mergeMediaIntoCloud ? { mergeMediaIntoCloud: true } : {}),
      };
      store.records.push(newRecord);
      existingById.set(productId, newRecord);
      addedIds.push(productId);
      continue;
    }

    if (hasOnlyEmptyOrFallbackImages(existingRecord.product.images)) {
      existingRecord.product = {
        ...existingRecord.product,
        images: validDiskImages,
        ...(validColorImages && Object.keys(validColorImages).length > 0
          ? {
              colorImages: {
                ...(existingRecord.product.colorImages || {}),
                ...validColorImages,
              },
            }
          : {}),
      };
      if (def.mergeMediaIntoCloud) {
        existingRecord.mergeMediaIntoCloud = true;
      }
      repairedIds.push(productId);
    }
  }

  return {
    changed: addedIds.length > 0 || repairedIds.length > 0,
    addedIds,
    repairedIds,
  };
}
