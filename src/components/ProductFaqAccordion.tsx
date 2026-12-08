import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, HelpCircle, MessageCircle } from 'lucide-react';
import { Language, Product } from '../types';
import {
  fetchPublishedProductFaqs,
} from '../services/productFaqService';
import {
  DEFAULT_PRODUCT_FAQS,
  getAvailableFaqTopics,
  PRODUCT_FAQ_TOPIC_LABELS,
  ProductFaqRecord,
  ProductFaqTopicFilter,
  resolveProductFaqsForProduct,
} from '../utils/productFaqHelpers';
import { sanitizeWhatsAppPhone } from '../utils/productWhatsappHelpers';
import { openExternalUrl } from '../utils/navigation';

export interface ProductFaqAccordionProps {
  product: Product;
  lang: Language;
  storeSettings?: {
    storeName?: string;
    storeNameAr?: string;
    whatsapp?: string;
  };
}

export const ProductFaqAccordion: React.FC<ProductFaqAccordionProps> = ({
  product,
  lang,
  storeSettings,
}) => {
  const [cloudFaqs, setCloudFaqs] = useState<ProductFaqRecord[]>([]);
  const [activeTopic, setActiveTopic] = useState<ProductFaqTopicFilter>('all');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const firstId = DEFAULT_PRODUCT_FAQS[0]?.id;
    return firstId ? new Set([firstId]) : new Set();
  });

  // Fetch published FAQs from Firestore while keeping instant local fallback ready
  useEffect(() => {
    let isMounted = true;

    fetchPublishedProductFaqs()
      .then((result) => {
        if (!isMounted || !Array.isArray(result.faqs) || result.faqs.length === 0) {
          return;
        }
        setCloudFaqs(result.faqs);
      })
      .catch(() => {
        // Resiliently keep local configuration when offline or unavailable
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const storeContext = useMemo(
    () => ({
      storeName:
        lang === 'ar'
          ? storeSettings?.storeNameAr || storeSettings?.storeName || 'ON ALAA STORE'
          : storeSettings?.storeName || 'ON ALAA STORE',
      whatsapp: storeSettings?.whatsapp || '70 773 067',
    }),
    [lang, storeSettings?.storeName, storeSettings?.storeNameAr, storeSettings?.whatsapp]
  );

  const allResolvedFaqs = useMemo(
    () =>
      resolveProductFaqsForProduct({
        product,
        cloudFaqs,
        localFaqs: DEFAULT_PRODUCT_FAQS,
        lang,
        storeSettings: storeContext,
        topicFilter: 'all',
      }),
    [product, cloudFaqs, lang, storeContext]
  );

  const visibleFaqs = useMemo(() => {
    if (activeTopic === 'all') return allResolvedFaqs;
    return allResolvedFaqs.filter((item) => item.topic === activeTopic);
  }, [allResolvedFaqs, activeTopic]);

  const availableTopics = useMemo(
    () => getAvailableFaqTopics(allResolvedFaqs, lang),
    [allResolvedFaqs, lang]
  );

  // Reset active topic and open first question cleanly when switching products
  useEffect(() => {
    setActiveTopic('all');
    const firstItem = allResolvedFaqs[0];
    setExpandedIds(firstItem ? new Set([firstItem.id]) : new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  // If user filters by topic and none of the currently expanded items remain visible, expand the first visible one
  const handleSelectTopic = (topic: ProductFaqTopicFilter) => {
    setActiveTopic(topic);
    const matching =
      topic === 'all'
        ? allResolvedFaqs
        : allResolvedFaqs.filter((item) => item.topic === topic);
    if (matching.length > 0) {
      const hasVisibleExpanded = matching.some((item) => expandedIds.has(item.id));
      if (!hasVisibleExpanded) {
        setExpandedIds(new Set([matching[0].id]));
      }
    }
  };

  const toggleItem = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allVisibleExpanded =
    visibleFaqs.length > 0 && visibleFaqs.every((item) => expandedIds.has(item.id));

  const handleToggleAll = () => {
    if (allVisibleExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(visibleFaqs.map((item) => item.id)));
    }
  };

  const handleAskSupportOnWhatsApp = () => {
    const phone = sanitizeWhatsAppPhone(storeSettings?.whatsapp);
    const productTitle = lang === 'ar' ? product.nameAr || product.name : product.name;
    const message =
      lang === 'ar'
        ? `مرحباً ${storeContext.storeName}، لدي سؤال حول المنتج: ${productTitle} (${product.sku || product.id}).`
        : `Hello ${storeContext.storeName}, I have a quick question about ${productTitle} (SKU: ${product.sku || product.id}).`;
    openExternalUrl(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`);
  };

  if (allResolvedFaqs.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="pdp-faq-heading"
      data-testid="pdp-faq-section"
      className="mt-12 pt-8 border-t border-[#E2E8F0] dark:border-slate-800 space-y-6"
    >
      {/* Clean Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#64748B] dark:text-slate-400">
            <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {lang === 'ar' ? 'إجابات فورية قبل الشراء' : 'Pre-Purchase Support'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {lang === 'ar'
                ? `${allResolvedFaqs.length} أسئلة شائعة`
                : `${allResolvedFaqs.length} answers`}
            </span>
          </div>
          <h2
            id="pdp-faq-heading"
            className="text-lg sm:text-xl font-semibold text-[#0A0F2C] dark:text-[#F8FAFC] m-0"
          >
            {lang === 'ar' ? 'الأسئلة الشائعة حول هذا المنتج' : 'Frequently Asked Questions'}
          </h2>
        </div>

        <button
          type="button"
          onClick={handleToggleAll}
          data-testid="pdp-faq-toggle-all"
          className="self-start sm:self-auto px-3.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 hover:border-[#0A0F2C] dark:hover:border-white text-xs font-semibold text-[#0A0F2C] dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0F2C] dark:focus-visible:ring-white"
        >
          {allVisibleExpanded
            ? lang === 'ar'
              ? 'طي الكل'
              : 'Collapse all'
            : lang === 'ar'
            ? 'عرض كل الإجابات'
            : 'Expand all'}
        </button>
      </div>

      {/* Topic Filter Bar (matching ProductDetailTabs underline styling) */}
      {availableTopics.length > 2 && (
        <div
          role="tablist"
          aria-label={lang === 'ar' ? 'تصنيف الأسئلة الشائعة' : 'Filter questions by topic'}
          className="flex items-center gap-5 sm:gap-7 border-b border-[#E2E8F0] dark:border-slate-800 overflow-x-auto"
        >
          {availableTopics.map((topicMeta) => {
            const isActive = activeTopic === topicMeta.key;
            return (
              <button
                key={topicMeta.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`pdp-faq-topic-${topicMeta.key}`}
                onClick={() => handleSelectTopic(topicMeta.key)}
                className={`relative pb-3 pt-1.5 text-xs sm:text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-colors border-b-2 -mb-[1px] focus-visible:outline-none focus-visible:text-[#0A0F2C] dark:focus-visible:text-white ${
                  isActive
                    ? 'border-[#0A0F2C] dark:border-white text-[#0A0F2C] dark:text-white font-semibold'
                    : 'border-transparent text-[#64748B] dark:text-slate-400 hover:text-[#0A0F2C] dark:hover:text-slate-200 font-medium'
                }`}
              >
                {topicMeta.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Collapsible Accordion Items */}
      <div
        className="rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-[#FFFFFF] dark:bg-[#0E1726] divide-y divide-[#E2E8F0] dark:divide-slate-800 overflow-hidden"
        data-testid="pdp-faq-list"
      >
        {visibleFaqs.map((item) => {
          const isExpanded = expandedIds.has(item.id);
          const triggerId = `pdp-faq-trigger-${item.id}`;
          const panelId = `pdp-faq-panel-${item.id}`;
          const topicLabel =
            lang === 'ar'
              ? PRODUCT_FAQ_TOPIC_LABELS[item.topic].labelAr
              : PRODUCT_FAQ_TOPIC_LABELS[item.topic].labelEn;

          return (
            <div key={item.id} data-testid={`pdp-faq-item-${item.id}`}>
              <h3 className="m-0">
                <button
                  type="button"
                  id={triggerId}
                  aria-expanded={isExpanded}
                  aria-controls={isExpanded ? panelId : undefined}
                  data-testid={`pdp-faq-trigger-${item.id}`}
                  onClick={() => toggleItem(item.id)}
                  className="w-full px-4 sm:px-6 py-4 flex items-center justify-between gap-4 text-start hover:bg-[#F8FAFC] dark:hover:bg-[#111A2E] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0A0F2C] dark:focus-visible:ring-white"
                >
                  <div className="space-y-1 min-w-0">
                    <span className="block text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                      {topicLabel}
                    </span>
                    <span className="block text-sm sm:text-[15px] font-semibold text-[#0A0F2C] dark:text-[#F8FAFC] leading-snug">
                      {item.question}
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-[#64748B] dark:text-slate-400 shrink-0 transition-transform duration-200 ${
                      isExpanded ? 'rotate-180 text-[#0A0F2C] dark:text-white' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </h3>

              {isExpanded && (
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={triggerId}
                  data-testid={`pdp-faq-panel-${item.id}`}
                  className="px-4 sm:px-6 pb-5 pt-0.5 text-xs sm:text-sm text-[#334155] dark:text-slate-300 leading-relaxed"
                >
                  <p className="m-0 max-w-4xl">{item.answer}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Direct Support Fallback Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#0E1726]">
        <p className="text-xs sm:text-[13px] text-[#475569] dark:text-slate-300 m-0">
          {lang === 'ar'
            ? 'هل لا يزال لديك استفسار حول المواصفات أو التوصيل؟ فريقنا يرد فوراً عبر واتساب.'
            : 'Still have a question about specs, compatibility, or delivery? Our team answers directly.'}
        </p>
        <button
          type="button"
          onClick={handleAskSupportOnWhatsApp}
          data-testid="pdp-faq-whatsapp-btn"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0A0F2C] hover:bg-[#16204A] dark:bg-white dark:text-[#0A0F2C] dark:hover:bg-slate-100 text-white text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer transition-colors"
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{lang === 'ar' ? 'اسألنا عبر واتساب' : 'Ask Support on WhatsApp'}</span>
        </button>
      </div>
    </section>
  );
};
