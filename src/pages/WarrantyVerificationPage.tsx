import React from 'react';
import { ShieldCheck, FileText, MapPin, MessageCircle, PackageSearch, Check, Minus } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { WarrantyCheckerTool } from '../components/WarrantyCheckerTool';

export const WarrantyVerificationPage: React.FC = () => {
  const { lang, setCurrentView, storeSettings } = useShop();
  const isArabic = lang === 'ar';
  const rawWhatsapp = (storeSettings.whatsapp || storeSettings.phone || '96170773067').replace(/\D/g, '');
  const waNumber = rawWhatsapp.startsWith('961')
    ? rawWhatsapp
    : rawWhatsapp.startsWith('0')
      ? `961${rawWhatsapp.slice(1)}`
      : `961${rawWhatsapp || '70773067'}`;
  const displayPhone = storeSettings.phone || '+961 70 773 067';
  const waMessage = isArabic
    ? 'مرحباً أون علاء ستور، أود التحقق من حالة كفالة جهازي.'
    : 'Hello ON ALAA STORE, I would like to confirm my device warranty status.';

  return (
    <div
      data-testid="warranty-verification-page"
      className="min-h-[100dvh] w-full bg-[#FFFFFF] dark:bg-[#0A0F1D] text-[#172033] dark:text-[#F8FAFC] py-8 sm:py-12"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Clean Breadcrumb */}
        <nav
          aria-label={isArabic ? 'مسار التنقل' : 'Breadcrumb'}
          className="print:hidden flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8] mb-6"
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
            {isArabic ? 'التحقق من الكفالة الرسمية' : 'Official Warranty Verification'}
          </span>
        </nav>

        {/* Primary Interactive Warranty Checker Tool */}
        <WarrantyCheckerTool standalone />

        {/* Coverage Scope & Service Standards (clean hairline layout, no nested card soup) */}
        <section
          aria-labelledby="warranty-coverage-guide-heading"
          className="mt-14 pt-12 border-t border-[#DCE5F0] dark:border-[#1E293B]"
        >
          <div className="max-w-2xl mb-8">
            <h2
              id="warranty-coverage-guide-heading"
              className="text-xl sm:text-2xl font-bold tracking-tight text-[#172033] dark:text-[#F8FAFC]"
            >
              {isArabic
                ? 'نطاق الكفالة الرسمية وآلية الفحص'
                : 'Official Coverage Scope & Verification Guide'}
            </h2>
            <p className="mt-2 text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              {isArabic
                ? 'تعتمد كفالتنا على الرقم التسلسلي أو IMEI الموثّق على الفاتورة الرسمية مع فحص رقمي عبر خوارزمية GSMA للتحقق من سلامة الرقم.'
                : 'Warranty eligibility is verified against your official invoice serial or IMEI number alongside real-time GSMA Luhn checksum validation.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
            {/* Column 1: Term */}
            <div className="pt-5 border-t border-[#DCE5F0] dark:border-[#1E293B]">
              <div className="flex items-center gap-2.5 text-[#007AFF] dark:text-[#38BDF8] mb-3">
                <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                  {isArabic ? 'مدة الكفالة الرسمية' : '12 to 24-Month Protection'}
                </h3>
              </div>
              <p className="text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                {isArabic
                  ? 'تشمل الهواتف الذكية والأجهزة اللوحية وأجهزة ماك بوك كفالة مصنعية رسمية تبدأ من تاريخ الشراء المدوّن على الفاتورة.'
                  : 'Flagship smartphones, tablets, laptops, and sealed accessories include official manufacturer defect coverage starting from your invoice purchase date.'}
              </p>
              <p className="mt-3 text-xs font-medium text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                {isArabic
                  ? 'المدة المحددة تظهر ضمن تفاصيل كل منتج وفاتورة.'
                  : 'Exact term (12 or 24 months) appears on every receipt and SKU.'}
              </p>
            </div>

            {/* Column 2: Covered vs Exclusions */}
            <div className="pt-5 border-t border-[#DCE5F0] dark:border-[#1E293B]">
              <div className="flex items-center gap-2.5 text-[#007AFF] dark:text-[#38BDF8] mb-3">
                <FileText className="w-5 h-5 shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                  {isArabic ? 'ما تشمله الكفالة وما يُستثنى' : 'What Is & Isn’t Covered'}
                </h3>
              </div>
              <ul className="space-y-2 text-sm text-[#475569] dark:text-[#94A3B8]">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {isArabic
                      ? 'أعطال المصنع في الشاشة أو البطارية أو اللوحة الأم'
                      : 'Verified hardware, display, battery, or board defects'}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {isArabic
                      ? 'أعطال منافذ الشحن والميكروفون والسماعات الأصلية'
                      : 'Genuine charging port, speaker, and mic malfunctions'}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Minus className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {isArabic
                      ? 'الكسور الفيزيائية أو أضرار السوائل أو العبث غير المعتمد'
                      : 'Physical drop cracks, liquid damage, or unauthorized repairs'}
                  </span>
                </li>
              </ul>
            </div>

            {/* Column 3: Direct Chouf Service */}
            <div className="pt-5 border-t border-[#DCE5F0] dark:border-[#1E293B]">
              <div className="flex items-center gap-2.5 text-[#007AFF] dark:text-[#38BDF8] mb-3">
                <MapPin className="w-5 h-5 shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                  {isArabic ? 'خدمة مباشرة في الشوف ولكل لبنان' : 'Chouf Hub & All-Lebanon Support'}
                </h3>
              </div>
              <p className="text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                {isArabic
                  ? 'أحضر جهازك مع الفاتورة الأصلية إلى متجرنا في الشوف، أو نسّق الاستلام عبر المندوب من أي منطقة في لبنان خلال ساعات العمل (10:00 صباحاً – 10:00 مساءً).'
                  : 'Bring your device and invoice to our Chouf showroom or coordinate courier intake from anywhere in Lebanon, open daily from 10:00 AM – 10:00 PM.'}
              </p>
              <p className="mt-3 text-xs font-medium text-[#64748B] dark:text-[#94A3B8] tabular-nums" dir="ltr">
                {displayPhone}
              </p>
            </div>
          </div>

          {/* Helpful Action Strip */}
          <div className="print:hidden mt-10 pt-8 border-t border-[#DCE5F0] dark:border-[#1E293B] flex flex-wrap items-center gap-3">
            <a
              href={`https://wa.me/${waNumber}?text=${encodeURIComponent(waMessage)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#007AFF] hover:bg-[#0062CC] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isArabic ? 'تأكيد عبر واتساب' : 'Confirm via WhatsApp'}</span>
            </a>

            <button
              type="button"
              onClick={() => setCurrentView('track-order')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#DCE5F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#111A2E] hover:border-[#007AFF] dark:hover:border-[#38BDF8] text-[#172033] dark:text-[#F8FAFC] text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <PackageSearch className="w-4 h-4 shrink-0 text-[#007AFF] dark:text-[#38BDF8]" aria-hidden="true" />
              <span>{isArabic ? 'تتبّع طلبك' : 'Track Order'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCurrentView('policy-warranty')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#DCE5F0] dark:border-[#1E293B] bg-transparent hover:border-[#007AFF] dark:hover:border-[#38BDF8] text-[#475569] dark:text-[#CBD5E1] hover:text-[#172033] dark:hover:text-[#F8FAFC] text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isArabic ? 'سياسة الكفالة الكاملة' : 'Read Full Warranty Policy'}</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};

export default WarrantyVerificationPage;
