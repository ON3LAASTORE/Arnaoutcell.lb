export type Language = 'en' | 'ar';

export type AdminRole = 'super_admin' | 'product_manager' | 'order_manager' | 'inventory_manager';

export type AdminPermission =
  | 'full_stock'
  | 'full_admin'
  | 'manage_products'
  | 'manage_orders'
  | 'manage_inventory'
  | 'manage_categories'
  | 'manage_content'
  | 'manage_customers'
  | 'manage_settings'
  | 'view_analytics'
  | 'view_audit_logs';

export interface AdminUser {
  id: string;
  username: string;
  name: string;
  role: AdminRole;
  email: string;
  permissions?: AdminPermission[];
}

export interface FirestoreAdminProfile {
  id?: string;
  uid?: string;
  username: string;
  name: string;
  email: string;
  role: AdminRole;
  permissions: AdminPermission[];
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type FirestoreUserRole = AdminRole | 'customer';

export interface FirestoreUserProfile {
  id?: string;
  uid: string;
  username: string;
  name?: string;
  email: string;
  role: FirestoreUserRole;
  permissions: AdminPermission[];
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface FirestoreInventoryRecord {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  brand?: string;
  category?: string;
  stock: number;
  lowStockThreshold?: number;
  warehouse?: string;
  updatedByUid?: string;
  updatedAt?: string;
}

export interface ProductVariant {
  id: string;
  name: string; // e.g. "256GB - Titanium Black" or "Midnight Blue"
  price: number;
  stock: number;
  sku: string;
  color?: string;
  image?: string;
}

export interface ProductColorOption {
  id: string;
  name: string;
  hex?: string;
  imageUrl: string;
  availableCapacities?: string[];
  priceAdjustment?: number;
}

export type ProductColorEntry = string | ProductColorOption;

export type ProductMediaRole = 'main' | 'gallery' | 'color' | 'attachment';

export interface ProductMediaFile {
  id: string;
  url: string;
  storagePath: string;
  fileName: string;
  contentType?: string;
  sizeBytes?: number;
  bucket?: string;
  role: ProductMediaRole;
  colorName?: string;
  order: number;
  uploadedAt: string;
  source?: 'firebase' | 'server' | 'base64' | 'local';
}

export interface ProductAttachment {
  id: string;
  name: string;
  url: string;
  storagePath: string;
  contentType?: string;
  sizeBytes?: number;
  bucket?: string;
  order: number;
  uploadedAt: string;
  source?: 'firebase' | 'server' | 'local';
}

export interface ProductSpec {
  group?: string; // e.g. "Performance", "Display", "Battery"
  label: string;
  value: string;
}

export interface Review {
  id: string;
  userName: string;
  rating: number; // 1-5
  comment: string;
  date: string;
  verifiedPurchase: boolean;
}

export interface Product {
  id: string;
  name: string;
  nameAr?: string;
  brand: string;
  category: string;
  subcategory?: string;
  sku: string;
  barcode?: string;
  originalPrice: number;
  price: number; // selling price
  discountPercentage?: number;
  stock: number;
  lowStockThreshold?: number;
  images: string[];
  mediaFiles?: ProductMediaFile[];
  attachments?: ProductAttachment[];
  videoUrl?: string;
  description: string;
  descriptionAr?: string;
  specifications: ProductSpec[];
  variants?: ProductVariant[];
  colors?: ProductColorEntry[];
  colorImages?: Record<string, string>;
  warrantyMonths: number;
  warrantyTerms?: string;
  isSpecialOffer?: boolean;
  offerExpiresAt?: string; // ISO date
  isFeatured?: boolean;
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  isPublished: boolean;
  rating: number;
  reviewCount: number;
  soldCount?: number;
  reviews?: Review[];
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  nameAr: string;
  slug: string;
  iconName: string;
  image?: string;
  description?: string;
  featured?: boolean;
  displayOrder: number;
  subcategories?: string[];
}

export interface Brand {
  id: string;
  name: string;
  logo: string;
  description?: string;
  featured?: boolean;
  productCount?: number;
}

export interface MarketingVideo {
  id: string;
  title: string;
  titleAr?: string;
  description: string;
  videoUrl: string;
  thumbnail: string;
  linkedProductIds: string[];
  isFeatured: boolean;
  isPublished: boolean;
  views?: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
  selectedColor?: string;
  selectedColorImage?: string;
  colorPriceAdjustment?: number;
  selectedVariant?: ProductVariant;
  bundleId?: string;
  bundleTitle?: string;
  bundleDiscountPct?: number;
}

export type OrderStatus =
  | 'new'
  | 'confirmed'
  | 'preparing'
  | 'ready_for_delivery'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export type PaymentMethod =
  | 'cod' // Cash on Delivery (USD / LBP market rate)
  | 'store_pickup' // Arranged Express Dispatch / Pickup (Chouf Hub)
  | 'whish_money' // Whish Money Transfer
  | 'omt_western_union'; // OMT / Western Union Transfer

export interface OrderItem {
  productId: string;
  productName: string;
  brand: string;
  price: number;
  quantity: number;
  image: string;
  color?: string;
  colorImage?: string;
  variantName?: string;
}

export interface CustomerDetails {
  fullName: string;
  phone: string;
  alternatePhone?: string;
  email?: string;
  cityArea: string; // e.g. "Chouf", "Beirut", "Tripoli"
  addressLine: string;
  buildingFloor?: string;
  notes?: string;
}

export interface WarrantyClaimInfo {
  status: 'claimed' | 'in_service' | 'replaced';
  claimedAt: string;
  claimReference?: string;
  resolution?: string;
  resolutionAr?: string;
  claimedProductIds?: string[];
}

export interface SimulatedSmsNotification {
  id: string;
  orderId: string;
  recipientName: string;
  recipientPhone: string;
  previousStatus: OrderStatus;
  newStatus: OrderStatus;
  channel: 'sms_simulation';
  deliveryStatus: 'simulated_sent';
  messageEn: string;
  messageAr: string;
  enCharCount: number;
  enSegments: number;
  arCharCount: number;
  arSegments: number;
  sentAtIso: string;
}

export interface Order {
  id: string; // e.g. "OAA-2027-1042"
  customer: CustomerDetails;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  currency: 'USD';
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: 'pending' | 'paid' | 'pay_on_delivery';
  orderDate: string;
  statusHistory: {
    status: OrderStatus;
    timestamp: string;
    note?: string;
  }[];
  smsNotifications?: SimulatedSmsNotification[];
  warrantyClaim?: WarrantyClaimInfo;
  adminNotes?: string;
}

export interface DeliveryZone {
  id: string;
  nameEn: string;
  nameAr: string;
  fee: number; // USD
  estimatedDays: string;
}

export interface StoreHolidayHourEntry {
  id: string;
  titleEn: string;
  titleAr: string;
  hoursEn: string;
  hoursAr: string;
  statusTagEn: string;
  statusTagAr: string;
  isClosed?: boolean;
}

export interface StoreOpeningSchedule {
  openTime: string; // e.g. "10:00"
  closeTime: string; // e.g. "22:00"
  daysOpenEn: string; // e.g. "Monday – Sunday"
  daysOpenAr: string; // e.g. "الإثنين – الأحد"
  displayHours: boolean;
  customMessageEn: string; // e.g. "OPEN EVERY DAY (10:00 AM – 10:00 PM)"
  customMessageAr: string; // e.g. "مفتوح يومياً (10:00 ص – 10:00 م)"
  timezone: string; // e.g. "Asia/Beirut"
  holidayHours?: StoreHolidayHourEntry[];
}

export interface StoreSettings {
  storeName: string;
  storeNameAr?: string;
  tagline: string;
  taglineAr: string;
  logoUrl?: string; // Persistent uploaded store logo (Base64 data URL or remote URL)
  phone: string;
  whatsapp: string;
  locationEn: string;
  locationAr: string;
  openingHoursEn: string;
  openingHoursAr: string;
  openingSchedule?: StoreOpeningSchedule;
  announcementBar: {
    enabled: boolean;
    textEn: string;
    textAr: string;
    bgColor: string;
    textColor: string;
    linkUrl?: string;
  };
  heroSlides: {
    id: string;
    titleEn: string;
    titleAr: string;
    subtitleEn: string;
    subtitleAr: string;
    badgeEn: string;
    badgeAr: string;
    image: string;
    ctaLink: string;
    ctaTextEn: string;
    ctaTextAr: string;
  }[];
  deliveryZones: DeliveryZone[];
}

export * from './socialMarketing';
