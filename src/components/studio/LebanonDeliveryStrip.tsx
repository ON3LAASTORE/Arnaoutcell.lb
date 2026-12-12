import React from 'react';
import { Banknote, MessageCircle, ShieldCheck, Truck } from 'lucide-react';
import { useShop } from '../../context/ShopContext';

export const LebanonDeliveryStrip: React.FC = () => {
  const { lang, setCurrentView } = useShop();
  const isRtl = lang === 'ar';

  const pillars = [
    {
      icon: Truck,
      kickerEn: '24–48h Delivery',
      kickerAr: 'توصيل خلال 24–48 ساعة',
      titleEn: 'All Lebanon Dispatch',
      titleAr: 'شحن لكافة المناطق اللبنانية',
      bodyEn:
        'Fast doorstep courier across Beirut, Mount Lebanon, Chouf, North, South, and Bekaa directly from our central hub.',
      bodyAr:
        'توصيل سريع إلى باب المنزل في بيروت، جبل لبنان، الشوف، الشمال، الجنوب والبقاع.',
    },
    {
      icon: ShieldCheck,
      kickerEn: '100% Authentic',
      kickerAr: 'أصالة مضمونة 100%',
      titleEn: 'Factory-Sealed & Serial Verified',
      titleAr: 'أجهزة مختومة وكفالة رسمية',
      bodyEn:
        'Every phone, headphone, peripheral, and power hub ships sealed with verified IMEI/serial and official warranty support.',
      bodyAr:
        'جميع الهواتف والسماعات والإكسسوارات مختومة من المصنع ومغطاة بكفالة رسمية معتمدة.',
    },
    {
      icon: Banknote,
      kickerEn: 'Flexible Checkout',
      kickerAr: 'خيارات دفع مرنة',
      titleEn: 'USD, L.L. COD & Whish Money',
      titleAr: 'الدفع نقداً بالدولار/اللبناني أو Whish',
      bodyEn:
        'Inspect your order at delivery and pay in Cash USD, Lebanese Pounds, or instant Whish Money transfer.',
      bodyAr:
        'افحص طلبك عند الاستلام وادفع نقداً بالدولار أو الليرة اللبنانية أو عبر Whish Money.',
    },
    {
      icon: MessageCircle,
      kickerEn: 'Chouf Hub Care',
      kickerAr: 'خدمة العملاء المباشرة',
      titleEn: 'Direct Tech Support: 70 773 067',
      titleAr: 'تواصل مباشر: 70 773 067',
      bodyEn:
        'Talk directly with our Lebanon specialists on WhatsApp for compatibility checks, bundle pricing, or order tracking.',
      bodyAr:
        'تحدث مباشرة مع فريقنا التقني عبر واتساب للمساعدة باختيار الجهاز المناسب ومتابعة طلبك.',
    },
  ];

  return (
    <section
      aria-labelledby="lebanon-trust-heading"
      className="bg-white dark:bg-[#070B14] text-[#0F172A] dark:text-[#F8FAFC] border-b border-[#E2E8F0] dark:border-[#1E293B]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div className="space-y-1.5">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#007AFF] dark:text-[#38BDF8]">
              {isRtl ? 'الثقة والشحن داخل لبنان' : 'Lebanon Storefront Guarantee'}
            </p>
            <h2
              id="lebanon-trust-heading"
              style={{ fontFamily: 'var(--font-heading)' }}
              className="text-2xl sm:text-3xl font-bold tracking-tight"
            >
              {isRtl ? 'مصمم للتسوق السريع والآمن في لبنان' : 'Built for Authentic Hardware Across Lebanon'}
            </h2>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setCurrentView('track-order')}
              className="px-4 py-2 rounded-xl border border-[#CBD5E1] dark:border-[#334155] text-xs font-semibold hover:border-[#007AFF] dark:hover:border-[#38BDF8] transition-colors cursor-pointer"
            >
              {isRtl ? 'تتبع طلبك' : 'Track Order'}
            </button>
            <button
              type="button"
              onClick={() => setCurrentView('contact')}
              className="px-4 py-2 rounded-xl bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              {isRtl ? 'تواصل معنا' : 'Contact & Hours'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {pillars.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.kickerEn}
                className="p-5 sm:p-6 rounded-2xl bg-[#F8FAFC] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] space-y-3"
              >
                <div className="w-10 h-10 rounded-xl bg-[#007AFF]/10 dark:bg-[#38BDF8]/10 text-[#007AFF] dark:text-[#38BDF8] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {isRtl ? item.kickerAr : item.kickerEn}
                </p>
                <h3
                  style={{ fontFamily: 'var(--font-heading)' }}
                  className="text-base font-bold text-[#0F172A] dark:text-white"
                >
                  {isRtl ? item.titleAr : item.titleEn}
                </h3>
                <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {isRtl ? item.bodyAr : item.bodyEn}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
