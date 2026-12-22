import React, { useState } from 'react';
import { Bell, Mail, Phone, TrendingDown } from 'lucide-react';
import { Language, Product } from '../types';
import {
  formatPriceDropUsd,
  formatVariantSummary,
} from '../utils/priceDropAlertHelpers';
import { PriceDropAlertChannel } from '../utils/priceDropModalHelpers';
import { PriceDropAlertModal } from './PriceDropAlertModal';

interface PriceDropAlertControlProps {
  product: Product;
  activePrice: number;
  selectedVariantId?: string;
  selectedColor?: string;
  selectedCapacityLabel?: string;
  variantName?: string;
  activeSku?: string;
  activeImageUrl?: string;
  lang: Language;
  source?: 'product_page' | 'quick_view';
  variant?: 'card' | 'compact';
  storeWhatsapp?: string;
}

export const PriceDropAlertControl: React.FC<PriceDropAlertControlProps> = ({
  product,
  activePrice,
  selectedVariantId,
  selectedColor,
  selectedCapacityLabel,
  variantName,
  activeSku,
  activeImageUrl,
  lang,
  source = 'product_page',
  variant = 'card',
  storeWhatsapp,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [initialChannel, setInitialChannel] = useState<PriceDropAlertChannel>('email');

  const isAr = lang === 'ar';
  const productTitle = isAr ? product.nameAr || product.name : product.name;
  const priceLabel = formatPriceDropUsd(activePrice);
  const variantLabel = formatVariantSummary({
    selectedColor,
    selectedCapacity: selectedCapacityLabel,
    variantName,
  });

  const openModal = (channel: PriceDropAlertChannel) => {
    setInitialChannel(channel);
    setIsModalOpen(true);
  };

  if (variant === 'compact') {
    return (
      <>
        <button
          type="button"
          data-testid="quickview-price-drop-trigger"
          onClick={() => openModal('email')}
          aria-label={
            isAr
              ? `تفعيل تنبيه انخفاض السعر لـ ${productTitle}`
              : `Get price drop alert for ${productTitle}`
          }
          className="h-11 w-full sm:w-auto px-4 rounded-full border border-[#BFDBFE] dark:border-sky-800/70 bg-[#F0F7FF] dark:bg-sky-950/35 hover:border-[#0070F3] dark:hover:border-[#38BDF8] text-[#005CC5] dark:text-[#7DD3FC] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
        >
          <Bell className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'أعلمني عند انخفاض السعر' : 'Price Drop Alert'}</span>
        </button>

        <PriceDropAlertModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          product={product}
          activePrice={activePrice}
          selectedVariantId={selectedVariantId}
          selectedVariantLabel={variantLabel}
          activeSku={activeSku}
          activeImageUrl={activeImageUrl}
          storeWhatsapp={storeWhatsapp}
          lang={lang}
          initialChannel={initialChannel}
          source={source === 'quick_view' ? 'quick_view_modal' : 'product_page_modal'}
        />
      </>
    );
  }

  return (
    <section
      aria-labelledby={`price-drop-heading-${product.id}`}
      data-testid="pdp-price-drop-card"
      className="rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#111A2E] p-4 space-y-3"
    >
      <div className="flex items-start gap-2.5">
        <div className="w-9 h-9 rounded-lg bg-[#EAF3FF] dark:bg-sky-950/60 text-[#0070F3] dark:text-[#38BDF8] flex items-center justify-center shrink-0 mt-0.5">
          <TrendingDown className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id={`price-drop-heading-${product.id}`}
              className="text-xs sm:text-[13px] font-bold text-[#0A0F2C] dark:text-[#F8FAFC] m-0"
            >
              {isAr ? 'أعلمني عند انخفاض السعر' : 'Notify Me on Price Drop'}
            </h2>
            <span
              dir="ltr"
              className="text-[11px] font-semibold text-[#0070F3] dark:text-[#38BDF8] tabular-nums"
            >
              {isAr ? `أقل من ${priceLabel}` : `Watching below ${priceLabel}`}
            </span>
          </div>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1 mb-0 leading-relaxed">
            {isAr
              ? `احصل على إشعار فوري عبر البريد الإلكتروني أو الهاتف / واتساب إذا انخفض سعر ${productTitle} عن ${priceLabel}.`
              : `Enter your email or phone number to be notified automatically when ${productTitle} goes on sale below ${priceLabel}.`}
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          data-testid="pdp-price-drop-open-btn"
          onClick={() => openModal('email')}
          className="h-11 sm:flex-1 px-4 rounded-xl bg-[#0070F3] hover:bg-[#005CC5] text-white text-xs font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
        >
          <Mail className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'تنبيه عبر البريد الإلكتروني' : 'Email Price Alert'}</span>
        </button>

        <button
          type="button"
          data-testid="pdp-whatsapp-alert-trigger"
          onClick={() => openModal('phone')}
          className="h-11 sm:flex-1 px-4 rounded-xl bg-white hover:bg-[#ECFDF5] dark:bg-[#0B1120] dark:hover:bg-emerald-950/50 border border-[#CBD5E1] dark:border-slate-700 hover:border-emerald-400 dark:hover:border-emerald-700 text-[#0A0F2C] dark:text-slate-100 hover:text-[#14532D] dark:hover:text-emerald-200 text-xs font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <Phone className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0" />
          <span>{isAr ? 'تنبيه الهاتف / واتساب' : 'Phone / WhatsApp Alert'}</span>
        </button>
      </div>

      <PriceDropAlertModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        product={product}
        activePrice={activePrice}
        selectedVariantId={selectedVariantId}
        selectedVariantLabel={variantLabel}
        activeSku={activeSku}
        activeImageUrl={activeImageUrl}
        storeWhatsapp={storeWhatsapp}
        lang={lang}
        initialChannel={initialChannel}
        source={source === 'quick_view' ? 'quick_view_modal' : 'product_page_modal'}
      />
    </section>
  );
};
