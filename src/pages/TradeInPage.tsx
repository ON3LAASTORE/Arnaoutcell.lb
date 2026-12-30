import React from 'react';
import { Calculator, ShieldCheck, ArrowLeftRight } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { TradeInEstimator } from '../components/TradeInEstimator';

export const TradeInPage: React.FC = () => {
  const { lang, setCurrentView } = useShop();
  const isArabic = lang === 'ar';

  return (
    <div
      data-testid="trade-in-page"
      className="min-h-[100dvh] w-full bg-[#FFFFFF] dark:bg-[#0A0F1D] text-[#172033] dark:text-[#F8FAFC] py-8 sm:py-12"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <nav
          aria-label={isArabic ? 'مسار التنقل' : 'Breadcrumb'}
          className="flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8] mb-7"
        >
          <button
            type="button"
            onClick={() => setCurrentView('home')}
            className="hover:text-[#007AFF] dark:hover:text-[#38BDF8] transition-colors cursor-pointer"
          >
            {isArabic ? 'الرئيسية' : 'Home'}
          </button>
          <span aria-hidden="true">/</span>
          <button
            type="button"
            onClick={() => setCurrentView('services')}
            className="hover:text-[#007AFF] dark:hover:text-[#38BDF8] transition-colors cursor-pointer"
          >
            {isArabic ? 'الخدمات' : 'Services'}
          </button>
          <span aria-hidden="true">/</span>
          <span className="text-[#172033] dark:text-[#F8FAFC] font-medium">
            {isArabic ? 'حاسبة الاستبدال' : 'Trade-In Estimator'}
          </span>
        </nav>

        <TradeInEstimator />

        {/* Editorial 3-Step Guide */}
        <section
          aria-labelledby="how-trade-in-works-heading"
          className="mt-16 pt-12 border-t border-[#DCE5F0] dark:border-[#1E293B]"
        >
          <h2
            id="how-trade-in-works-heading"
            className="text-xl sm:text-2xl font-bold tracking-tight text-[#172033] dark:text-[#F8FAFC] mb-8"
          >
            {isArabic ? 'كيف تتم عملية الاستبدال؟' : 'How trade-in works'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
            <div className="pt-5 border-t border-[#DCE5F0] dark:border-[#1E293B] space-y-2.5">
              <div className="flex items-center gap-2 text-[#007AFF] dark:text-[#38BDF8]">
                <Calculator className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="text-xs font-mono font-semibold">01</span>
              </div>
              <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                {isArabic ? 'احسب التقدير أونلاين' : 'Get an instant online estimate'}
              </h3>
              <p className="text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                {isArabic
                  ? 'أدخل مواصفات هاتفك الحالي وحالته لرؤية نطاق السعر التقديري والفرق المطلوب للترقية فوراً.'
                  : 'Answer a few quick questions about your model, battery, and condition to see your value range and net upgrade cost.'}
              </p>
            </div>

            <div className="pt-5 border-t border-[#DCE5F0] dark:border-[#1E293B] space-y-2.5">
              <div className="flex items-center gap-2 text-[#007AFF] dark:text-[#38BDF8]">
                <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="text-xs font-mono font-semibold">02</span>
              </div>
              <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                {isArabic ? 'فحص سريع وتصفير آمن' : 'Quick check & secure wipe'}
              </h3>
              <p className="text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                {isArabic
                  ? 'أرسل التقدير عبر واتساب (70773067) لننسّق فحص الجهاز السريع مع نقل بياناتك ومسح الحسابات بأمان تام.'
                  : 'Share your quote on WhatsApp (70773067) to arrange a 5-minute verification alongside data transfer and iCloud/Google sign-out.'}
              </p>
            </div>

            <div className="pt-5 border-t border-[#DCE5F0] dark:border-[#1E293B] space-y-2.5">
              <div className="flex items-center gap-2 text-[#007AFF] dark:text-[#38BDF8]">
                <ArrowLeftRight className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="text-xs font-mono font-semibold">03</span>
              </div>
              <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                {isArabic ? 'خصم فوري على جهازك الجديد' : 'Instant credit on your upgrade'}
              </h3>
              <p className="text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                {isArabic
                  ? 'يُخصم المبلغ مباشرة من سعر الهاتف الجديد مع توصيل سريع لكافة مناطق لبنان وكفالة رسمية معتمدة.'
                  : 'Your confirmed credit is deducted immediately from your new phone price, with official warranty and all-Lebanon delivery.'}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
