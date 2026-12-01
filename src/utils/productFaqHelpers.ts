import { Language, Product } from '../types';

export type ProductFaqTopic =
  | 'product'
  | 'warranty'
  | 'shipping'
  | 'payment'
  | 'returns'
  | 'authenticity';

export type ProductFaqTopicFilter = 'all' | ProductFaqTopic;

export const PRODUCT_FAQ_TOPICS: readonly ProductFaqTopic[] = [
  'product',
  'warranty',
  'shipping',
  'payment',
  'returns',
  'authenticity',
] as const;

export const PRODUCT_FAQ_CONSTRAINTS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  idMaxLength: 128,
  questionMaxLength: 300,
  answerMaxLength: 2000,
  topicMaxLength: 32,
  categoryMaxLength: 64,
  updatedAtMaxLength: 64,
  minDisplayOrder: 0,
  maxDisplayOrder: 10000,
} as const;

export interface ProductFaqRecord {
  id: string;
  questionEn: string;
  questionAr: string;
  answerEn: string;
  answerAr: string;
  topic: ProductFaqTopic;
  productId?: string;
  category?: string;
  displayOrder: number;
  isPublished: boolean;
  updatedAt?: string;
}

export interface ResolvedProductFaqItem {
  id: string;
  topic: ProductFaqTopic;
  question: string;
  answer: string;
  questionEn: string;
  questionAr: string;
  answerEn: string;
  answerAr: string;
  source: 'firestore' | 'local';
  isProductSpecific: boolean;
  isCategorySpecific: boolean;
  displayOrder: number;
}

export interface ProductFaqTopicMeta {
  key: ProductFaqTopicFilter;
  labelEn: string;
  labelAr: string;
}

export const PRODUCT_FAQ_TOPIC_LABELS: Record<
  ProductFaqTopicFilter,
  { labelEn: string; labelAr: string }
> = {
  all: { labelEn: 'All Questions', labelAr: 'كل الأسئلة' },
  authenticity: { labelEn: 'Authenticity', labelAr: 'الأصالة' },
  warranty: { labelEn: 'Warranty', labelAr: 'الكفالة' },
  product: { labelEn: 'Device & Specs', labelAr: 'الجهاز والمواصفات' },
  shipping: { labelEn: 'Delivery', labelAr: 'التوصيل' },
  payment: { labelEn: 'Payment', labelAr: 'الدفع' },
  returns: { labelEn: 'Returns & Support', labelAr: 'الاستبدال والدعم' },
};

/**
 * Curated default local configuration for product detail pages.
 * Acts both as the instant initial configuration and as fallback data when
 * Firestore `product_faqs` has no overrides or is offline / quota-limited.
 * Supports dynamic {{placeholders}} enriched from the active Product record.
 */
export const DEFAULT_PRODUCT_FAQS: ProductFaqRecord[] = [
  {
    id: 'faq-pdp-authenticity',
    topic: 'authenticity',
    displayOrder: 10,
    isPublished: true,
    questionEn: 'Is {{productName}} 100% original and factory sealed?',
    questionAr: 'هل {{productNameAr}} أصلي 100% ومغلف من المصنع؟',
    answerEn:
      'Yes. Every {{brand}} unit sold by {{storeName}} is 100% original, brand-new, and shipped factory sealed with its official serial number (SKU: {{sku}}) and printed store invoice.',
    answerAr:
      'نعم، جميع أجهزة {{brand}} المتوفرة في {{storeName}} أصلية 100% وجديدة تماماً بتغليف المصنع الرسمي، وتصلك مع الرقم التسلسلي الأصلي (رمز المنتج: {{sku}}) وفاتورة رسمية من المتجر.',
  },
  {
    id: 'faq-pdp-warranty',
    topic: 'warranty',
    displayOrder: 20,
    isPublished: true,
    questionEn: 'What warranty coverage is included with {{productName}}?',
    questionAr: 'ما هي مدة وشروط الكفالة المشمولة مع {{productNameAr}}؟',
    answerEn:
      '{{productName}} includes a {{warrantyMonths}}-month official warranty covering verified factory hardware defects (plus a 7-day replacement guarantee for confirmed manufacturing faults). {{warrantyExtraEn}}',
    answerAr:
      'يشمل {{productNameAr}} كفالة رسمية لمدة {{warrantyMonths}} شهراً تغطي العيوب المصنعية المؤكدة (مع ضمان استبدال خلال 7 أيام في حال وجود أي خلل مصنعي). {{warrantyExtraAr}}',
  },
  {
    id: 'faq-pdp-availability-variants',
    topic: 'product',
    displayOrder: 30,
    isPublished: true,
    questionEn: 'Is {{productName}} currently in stock and what options are available?',
    questionAr: 'هل {{productNameAr}} متوفر حالياً وما هي الخيارات والألوان المتاحة؟',
    answerEn:
      '{{stockStatusEn}} {{variantSummaryEn}} You can select your preferred option above or tap "Quick Order via WhatsApp" to confirm exact color and stock directly with our team.',
    answerAr:
      '{{stockStatusAr}} {{variantSummaryAr}} يمكنك اختيار المواصفات أو اللون المفضل أعلاه أو الضغط على "اطلب سريعاً عبر واتساب" لتأكيد التوفر الفوري مع فريقنا.',
  },
  {
    id: 'faq-pdp-smartphone-pta',
    topic: 'product',
    category: 'Smartphones',
    displayOrder: 35,
    isPublished: true,
    questionEn: 'Is {{productName}} factory unlocked and compatible with Lebanese networks?',
    questionAr: 'هل هاتف {{productNameAr}} مفتوح رسمياً ويعمل على جميع الشبكات في لبنان؟',
    answerEn:
      'Yes, every {{brand}} smartphone we stock is factory unlocked globally and works cleanly with Alfa and Touch 4G/5G SIM cards and eSIMs in Lebanon.',
    answerAr:
      'نعم، جميع هواتف {{brand}} لدينا مفتوحة رسمياً على كافة الشبكات العالمية وتعمل بكفاءة كاملة مع شرائح Alfa وTouch وخدمات eSIM في لبنان.',
  },
  {
    id: 'faq-pdp-audio-compatibility',
    topic: 'product',
    category: 'Audio',
    displayOrder: 35,
    isPublished: true,
    questionEn: 'Does {{productName}} work with both iPhone and Android devices?',
    questionAr: 'هل يعمل {{productNameAr}} مع أجهزة iPhone وAndroid معاً؟',
    answerEn:
      'Yes, {{brand}} wireless audio products pair seamlessly via Bluetooth with iOS (iPhone/iPad), Android smartphones, laptops, and tablets.',
    answerAr:
      'نعم، سماعات وأجهزة الصوت من {{brand}} تقترن بسهولة عبر البلوتوث مع أجهزة iPhone وAndroid واللابتوبات والأجهزة اللوحية.',
  },
  {
    id: 'faq-pdp-charging-safety',
    topic: 'product',
    category: 'Chargers',
    displayOrder: 35,
    isPublished: true,
    questionEn: 'Does {{productName}} support fast charging and Lebanese 220V power outlets?',
    questionAr: 'هل يدعم {{productNameAr}} الشحن السريع والعمل على كهرباء 220 فولت في لبنان؟',
    answerEn:
      'Yes, {{brand}} chargers and power accessories support universal 100V–240V input with built-in surge, overheat, and short-circuit protection for safe fast charging.',
    answerAr:
      'نعم، تدعم شواحن وملحقات {{brand}} الجهد العالمي 100–240 فولت مع حماية مدمجة ضد ارتفاع الجهد والحرارة لضمان شحن سريع وآمن.',
  },
  {
    id: 'faq-pdp-lebanon-delivery',
    topic: 'shipping',
    displayOrder: 40,
    isPublished: true,
    questionEn: 'How long does delivery take across Lebanon and can I inspect my order?',
    questionAr: 'كم يستغرق التوصيل داخل لبنان وهل يمكنني معاينة الطلب عند الاستلام؟',
    answerEn:
      'We deliver door-to-door across all Lebanon: same day or within 24 hours in Chouf & Mount Lebanon ($2), 1–2 business days in Greater Beirut ($3), and 1–3 business days in North, South, and Bekaa ($4). You may inspect the outer seal, model, and invoice before paying.',
    answerAr:
      'نوفر توصيلاً سريعاً لجميع المناطق اللبنانية: في نفس اليوم أو خلال 24 ساعة في الشوف وجبل لبنان ($2)، 1–2 يوم عمل في بيروت ($3)، و1–3 أيام في الشمال والجنوب والبقاع ($4). يمكنك مطابقة الموديل والفاتورة عند الاستلام قبل الدفع.',
  },
  {
    id: 'faq-pdp-payment-methods',
    topic: 'payment',
    displayOrder: 50,
    isPublished: true,
    questionEn: 'What payment methods can I use for {{productName}}?',
    questionAr: 'ما هي طرق الدفع المتاحة لشراء {{productNameAr}}؟',
    answerEn:
      'You can pay Cash on Delivery (COD) in Fresh USD or Lebanese Pounds at the daily market exchange rate, or transfer via Whish Money prior to dispatch with zero hidden fees.',
    answerAr:
      'يمكنك الدفع نقداً عند الاستلام بالدولار الأمريكي الفريش أو بالليرة اللبنانية وفق سعر الصرف اليومي، أو التحويل عبر Whish Money قبل الشحن دون أي رسوم مخفية.',
  },
  {
    id: 'faq-pdp-returns-exchange',
    topic: 'returns',
    displayOrder: 60,
    isPublished: true,
    questionEn: 'What is the return and exchange policy if I need help?',
    questionAr: 'ما هي سياسة الاستبدال والإرجاع وكيف أتواصل للدعم؟',
    answerEn:
      'Unopened factory-sealed items can be exchanged or returned within 3 days of delivery with the original invoice, and verified factory defects qualify for replacement. Need fast help? Message us anytime on WhatsApp ({{whatsapp}}).',
    answerAr:
      'يمكن استبدال أو إرجاع المنتجات غير المفتوحة بتغليف المصنع خلال 3 أيام من الاستلام مع الفاتورة الأصلية، وتستبدل العيوب المصنعية المؤكدة وفق شروط الضمان. للاستفسار السريع تواصل معنا على واتساب ({{whatsapp}}).',
  },
];

export function isValidProductFaqId(id: string): boolean {
  if (typeof id !== 'string') return false;
  const trimmed = id.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= PRODUCT_FAQ_CONSTRAINTS.idMaxLength &&
    PRODUCT_FAQ_CONSTRAINTS.idPattern.test(trimmed)
  );
}

export function normalizeFaqTopic(value: unknown): ProductFaqTopic {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase() as ProductFaqTopic;
    if (PRODUCT_FAQ_TOPICS.includes(lower)) {
      return lower;
    }
  }
  return 'product';
}

export function cleanProductFaqForFirestore(
  faq: Partial<ProductFaqRecord> & { id: string }
): Record<string, unknown> {
  const safeId = faq.id.trim().slice(0, PRODUCT_FAQ_CONSTRAINTS.idMaxLength);
  const safeQuestionEn = (faq.questionEn || 'Product Question')
    .trim()
    .slice(0, PRODUCT_FAQ_CONSTRAINTS.questionMaxLength) || 'Product Question';
  const safeQuestionAr = (faq.questionAr || safeQuestionEn)
    .trim()
    .slice(0, PRODUCT_FAQ_CONSTRAINTS.questionMaxLength) || safeQuestionEn;
  const safeAnswerEn = (faq.answerEn || 'Contact ON ALAA STORE support for details.')
    .trim()
    .slice(0, PRODUCT_FAQ_CONSTRAINTS.answerMaxLength) || 'Contact ON ALAA STORE support for details.';
  const safeAnswerAr = (faq.answerAr || safeAnswerEn)
    .trim()
    .slice(0, PRODUCT_FAQ_CONSTRAINTS.answerMaxLength) || safeAnswerEn;

  const rawOrder = Number(faq.displayOrder);
  const safeDisplayOrder = Number.isFinite(rawOrder)
    ? Math.max(
        PRODUCT_FAQ_CONSTRAINTS.minDisplayOrder,
        Math.min(PRODUCT_FAQ_CONSTRAINTS.maxDisplayOrder, Math.round(rawOrder))
      )
    : 50;

  const payload: Record<string, unknown> = {
    id: safeId,
    questionEn: safeQuestionEn,
    questionAr: safeQuestionAr,
    answerEn: safeAnswerEn,
    answerAr: safeAnswerAr,
    topic: normalizeFaqTopic(faq.topic),
    displayOrder: safeDisplayOrder,
    isPublished: faq.isPublished !== false,
  };

  if (typeof faq.productId === 'string' && isValidProductFaqId(faq.productId)) {
    payload.productId = faq.productId.trim().slice(0, PRODUCT_FAQ_CONSTRAINTS.idMaxLength);
  }
  if (typeof faq.category === 'string' && faq.category.trim().length > 0) {
    payload.category = faq.category.trim().slice(0, PRODUCT_FAQ_CONSTRAINTS.categoryMaxLength);
  }
  if (typeof faq.updatedAt === 'string' && faq.updatedAt.trim().length > 0) {
    payload.updatedAt = faq.updatedAt.trim().slice(0, PRODUCT_FAQ_CONSTRAINTS.updatedAtMaxLength);
  }

  return payload;
}

export function validateProductFaqPayload(payload: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Payload must be an object'] };
  }

  const record = payload as Record<string, unknown>;
  const allowedKeys = new Set([
    'id',
    'questionEn',
    'questionAr',
    'answerEn',
    'answerAr',
    'topic',
    'productId',
    'category',
    'displayOrder',
    'isPublished',
    'updatedAt',
  ]);
  const requiredKeys = [
    'id',
    'questionEn',
    'questionAr',
    'answerEn',
    'answerAr',
    'topic',
    'displayOrder',
    'isPublished',
  ];

  for (const key of requiredKeys) {
    if (!(key in record)) {
      errors.push(`Missing required field: ${key}`);
    }
  }

  for (const key of Object.keys(record)) {
    if (!allowedKeys.has(key)) {
      errors.push(`Unexpected field: ${key}`);
    }
  }

  if (typeof record.id !== 'string' || !isValidProductFaqId(record.id)) {
    errors.push('Invalid id format or length');
  }
  if (
    typeof record.questionEn !== 'string' ||
    record.questionEn.trim().length === 0 ||
    record.questionEn.length > PRODUCT_FAQ_CONSTRAINTS.questionMaxLength
  ) {
    errors.push('Invalid questionEn');
  }
  if (
    typeof record.questionAr !== 'string' ||
    record.questionAr.trim().length === 0 ||
    record.questionAr.length > PRODUCT_FAQ_CONSTRAINTS.questionMaxLength
  ) {
    errors.push('Invalid questionAr');
  }
  if (
    typeof record.answerEn !== 'string' ||
    record.answerEn.trim().length === 0 ||
    record.answerEn.length > PRODUCT_FAQ_CONSTRAINTS.answerMaxLength
  ) {
    errors.push('Invalid answerEn');
  }
  if (
    typeof record.answerAr !== 'string' ||
    record.answerAr.trim().length === 0 ||
    record.answerAr.length > PRODUCT_FAQ_CONSTRAINTS.answerMaxLength
  ) {
    errors.push('Invalid answerAr');
  }
  if (typeof record.topic !== 'string' || !PRODUCT_FAQ_TOPICS.includes(record.topic as ProductFaqTopic)) {
    errors.push('Invalid topic');
  }
  if (
    'productId' in record &&
    (typeof record.productId !== 'string' || !isValidProductFaqId(record.productId))
  ) {
    errors.push('Invalid productId');
  }
  if (
    'category' in record &&
    (typeof record.category !== 'string' ||
      record.category.trim().length === 0 ||
      record.category.length > PRODUCT_FAQ_CONSTRAINTS.categoryMaxLength)
  ) {
    errors.push('Invalid category');
  }
  if (
    typeof record.displayOrder !== 'number' ||
    !Number.isFinite(record.displayOrder) ||
    record.displayOrder < PRODUCT_FAQ_CONSTRAINTS.minDisplayOrder ||
    record.displayOrder > PRODUCT_FAQ_CONSTRAINTS.maxDisplayOrder
  ) {
    errors.push('Invalid displayOrder');
  }
  if (typeof record.isPublished !== 'boolean') {
    errors.push('isPublished must be boolean');
  }
  if (
    'updatedAt' in record &&
    (typeof record.updatedAt !== 'string' ||
      record.updatedAt.length > PRODUCT_FAQ_CONSTRAINTS.updatedAtMaxLength)
  ) {
    errors.push('Invalid updatedAt');
  }

  return { valid: errors.length === 0, errors };
}

function buildTemplateContext(
  product: Product,
  storeSettings?: { storeName?: string; whatsapp?: string }
): Record<string, string> {
  const warrantyMonths = Number.isFinite(Number(product.warrantyMonths))
    ? Math.max(0, Math.round(Number(product.warrantyMonths)))
    : 12;

  const productName = product.name?.trim() || 'This device';
  const productNameAr = product.nameAr?.trim() || productName;
  const brand = product.brand?.trim() || 'ON ALAA STORE';
  const category = product.category?.trim() || 'Electronics';
  const sku = product.sku?.trim() || product.id;
  const storeName = storeSettings?.storeName?.trim() || 'ON ALAA STORE';
  const whatsapp = storeSettings?.whatsapp?.trim() || '70 773 067';

  const stockCount = Math.max(0, Number(product.stock) || 0);
  const stockStatusEn =
    stockCount > 0
      ? `Yes, ${productName} is currently in stock (${stockCount} ${stockCount === 1 ? 'unit' : 'units'} ready for dispatch).`
      : `${productName} is temporarily out of stock — you can enable restock email alerts or message us on WhatsApp for incoming ETA.`;
  const stockStatusAr =
    stockCount > 0
      ? `نعم، ${productNameAr} متوفر حالياً في المخزون (${stockCount} قطعة جاهزة للتوصيل الفوري).`
      : `نفذت كمية ${productNameAr} مؤقتاً — يمكنك تفعيل إشعارات التوفر أو مراسلتنا عبر واتساب لمعرفة موعد الوصول القادم.`;

  const variantCount = Array.isArray(product.variants) ? product.variants.length : 0;
  const colorCount = Array.isArray(product.colors) ? product.colors.length : 0;
  const optionPartsEn: string[] = [];
  const optionPartsAr: string[] = [];
  if (variantCount > 0) {
    optionPartsEn.push(`${variantCount} capacity/edition ${variantCount === 1 ? 'option' : 'options'}`);
    optionPartsAr.push(`${variantCount} خيارات للسعة أو الإصدار`);
  }
  if (colorCount > 0) {
    optionPartsEn.push(`${colorCount} ${colorCount === 1 ? 'finish' : 'finishes'}`);
    optionPartsAr.push(`${colorCount} ألوان متوفرة`);
  }

  const variantSummaryEn =
    optionPartsEn.length > 0 ? `Available with ${optionPartsEn.join(' and ')}.` : '';
  const variantSummaryAr =
    optionPartsAr.length > 0 ? `يتوفر بـ ${optionPartsAr.join(' و')}.` : '';

  const warrantyExtraEn = product.warrantyTerms?.trim() ? product.warrantyTerms.trim() : '';
  const warrantyExtraAr = product.warrantyTerms?.trim() ? product.warrantyTerms.trim() : '';

  return {
    productName,
    productNameAr,
    brand,
    category,
    sku,
    warrantyMonths: String(warrantyMonths),
    stockStatusEn,
    stockStatusAr,
    variantSummaryEn,
    variantSummaryAr,
    warrantyExtraEn,
    warrantyExtraAr,
    storeName,
    whatsapp,
  };
}

export function interpolateFaqTemplate(
  template: string,
  product: Product,
  storeSettings?: { storeName?: string; whatsapp?: string }
): string {
  const ctx = buildTemplateContext(product, storeSettings);
  return template
    .replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_match, key: string) => ctx[key] ?? '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function doesFaqMatchProduct(faq: ProductFaqRecord, product: Product): boolean {
  if (faq.isPublished === false) return false;

  if (faq.productId && faq.productId.trim().length > 0) {
    return faq.productId.trim() === product.id.trim();
  }

  if (faq.category && faq.category.trim().length > 0) {
    const target = faq.category.trim().toLowerCase();
    const productCat = (product.category || '').trim().toLowerCase();
    const productSub = (product.subcategory || '').trim().toLowerCase();
    return (
      productCat === target ||
      productCat.includes(target) ||
      target.includes(productCat) ||
      (productSub.length > 0 && (productSub === target || productSub.includes(target)))
    );
  }

  return true;
}

export interface ResolveProductFaqsParams {
  product: Product;
  cloudFaqs?: ProductFaqRecord[];
  localFaqs?: ProductFaqRecord[];
  lang?: Language;
  storeSettings?: { storeName?: string; whatsapp?: string };
  topicFilter?: ProductFaqTopicFilter;
  searchQuery?: string;
}

/**
 * Merges Firestore FAQs with local fallback FAQs, matches scope against the active
 * product/category, interpolates live product details, sorts consistently, and applies filters.
 */
export function resolveProductFaqsForProduct({
  product,
  cloudFaqs = [],
  localFaqs = DEFAULT_PRODUCT_FAQS,
  lang = 'en',
  storeSettings,
  topicFilter = 'all',
  searchQuery = '',
}: ResolveProductFaqsParams): ResolvedProductFaqItem[] {
  const byId = new Map<string, { record: ProductFaqRecord; source: 'firestore' | 'local' }>();

  for (const item of localFaqs) {
    if (!item?.id) continue;
    byId.set(item.id, { record: item, source: 'local' });
  }

  for (const item of cloudFaqs) {
    if (!item?.id) continue;
    // Cloud docs override local defaults with same ID (including unpublishing via isPublished: false)
    byId.set(item.id, { record: item, source: 'firestore' });
  }

  const matched: ResolvedProductFaqItem[] = [];

  for (const { record, source } of byId.values()) {
    if (!doesFaqMatchProduct(record, product)) continue;

    const questionEn = interpolateFaqTemplate(record.questionEn, product, storeSettings);
    const questionAr = interpolateFaqTemplate(record.questionAr, product, storeSettings);
    const answerEn = interpolateFaqTemplate(record.answerEn, product, storeSettings);
    const answerAr = interpolateFaqTemplate(record.answerAr, product, storeSettings);

    matched.push({
      id: record.id,
      topic: normalizeFaqTopic(record.topic),
      question: lang === 'ar' ? questionAr || questionEn : questionEn || questionAr,
      answer: lang === 'ar' ? answerAr || answerEn : answerEn || answerAr,
      questionEn,
      questionAr,
      answerEn,
      answerAr,
      source,
      isProductSpecific: Boolean(record.productId && record.productId.trim() === product.id.trim()),
      isCategorySpecific: Boolean(!record.productId && record.category && record.category.trim()),
      displayOrder: Number.isFinite(Number(record.displayOrder)) ? Number(record.displayOrder) : 999,
    });
  }

  matched.sort((a, b) => {
    // Product-specific FAQs appear first if tied or ordered ahead, otherwise follow displayOrder
    if (a.displayOrder !== b.displayOrder) {
      return a.displayOrder - b.displayOrder;
    }
    if (a.isProductSpecific !== b.isProductSpecific) {
      return a.isProductSpecific ? -1 : 1;
    }
    if (a.isCategorySpecific !== b.isCategorySpecific) {
      return a.isCategorySpecific ? -1 : 1;
    }
    return a.id.localeCompare(b.id);
  });

  return filterProductFaqs(matched, topicFilter, searchQuery);
}

export function filterProductFaqs(
  items: ResolvedProductFaqItem[],
  topicFilter: ProductFaqTopicFilter = 'all',
  searchQuery: string = ''
): ResolvedProductFaqItem[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  return items.filter((item) => {
    if (topicFilter !== 'all' && item.topic !== topicFilter) {
      return false;
    }
    if (!normalizedQuery) return true;

    return (
      item.questionEn.toLowerCase().includes(normalizedQuery) ||
      item.questionAr.toLowerCase().includes(normalizedQuery) ||
      item.answerEn.toLowerCase().includes(normalizedQuery) ||
      item.answerAr.toLowerCase().includes(normalizedQuery)
    );
  });
}

export function getAvailableFaqTopics(
  items: ResolvedProductFaqItem[],
  lang: Language = 'en'
): Array<{ key: ProductFaqTopicFilter; label: string; count: number }> {
  const counts = new Map<ProductFaqTopic, number>();
  for (const item of items) {
    counts.set(item.topic, (counts.get(item.topic) ?? 0) + 1);
  }

  const result: Array<{ key: ProductFaqTopicFilter; label: string; count: number }> = [
    {
      key: 'all',
      label:
        lang === 'ar' ? PRODUCT_FAQ_TOPIC_LABELS.all.labelAr : PRODUCT_FAQ_TOPIC_LABELS.all.labelEn,
      count: items.length,
    },
  ];

  for (const topic of PRODUCT_FAQ_TOPICS) {
    const count = counts.get(topic) ?? 0;
    if (count > 0) {
      const meta = PRODUCT_FAQ_TOPIC_LABELS[topic];
      result.push({
        key: topic,
        label: lang === 'ar' ? meta.labelAr : meta.labelEn,
        count,
      });
    }
  }

  return result;
}
