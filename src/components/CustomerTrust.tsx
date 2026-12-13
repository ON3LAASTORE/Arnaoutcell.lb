import React from 'react';
import { useShop } from '../context/ShopContext';
import { ShieldCheck, Truck, Headphones, RefreshCw, Check } from 'lucide-react';
import { resolveStoreLogoUrl } from '../utils/storeSettingsHelpers';
import { LazyImage } from './LazyImage';
import { ScrollReveal } from './animations/ScrollReveal';
import { SpatialTiltCard } from './animations/SpatialTiltCard';

export const CustomerTrust: React.FC = () => {
  const { lang, storeSettings } = useShop();

  const trustPoints = [
    {
      icon: ShieldCheck,
      color: 'text-[#007AFF] bg-[#EAF3FF] border-[#BAE6FD]',
      titleEn: '100% Genuine Guaranteed',
      titleAr: 'أجهزة أصلية 100% ومكفولة',
      descEn:
        'All smartphones, laptops, audio gear, and tech accessories are brand new and sourced from authorized regional distributors.',
      descAr:
        'كافة الهواتف الذكية وأجهزة اللابتوب والملحقات أصلية ومستوردة من الوكلاء المعتمدين مع فواتير وكفالات واضحة.',
    },
    {
      icon: Truck,
      color: 'text-[#007AFF] bg-[#EAF3FF] border-[#BAE6FD]',
      titleEn: 'Delivery Available to All Lebanon',
      titleAr: 'التوصيل متاح لجميع مناطق لبنان',
      descEn:
        'Fast and reliable door-to-door delivery across all Lebanese cities and towns, dispatched carefully from our Chouf hub.',
      descAr:
        'خدمة توصيل سريعة وموثوقة حتى باب بيتك في كافة المحافظات والمناطق اللبنانية، مع تجهيز فوري من مركزنا في الشوف.',
    },
    {
      icon: RefreshCw,
      color: 'text-[#16A34A] bg-emerald-50 border-emerald-200',
      titleEn: 'Store & Agent Warranty',
      titleAr: 'كفالة الوكيل والمتجر',
      descEn:
        'Hardware defect coverage up to 12-24 months. Dedicated tech specialists to assist with inquiries, repairs, and official warranty claims.',
      descAr:
        'كفالة رسمية من 12 إلى 24 شهراً ضد عيوب المصنع مع فريق تقني متخصص لمتابعة كافة الاستفسارات والكفالات المعتمدة.',
    },
    {
      icon: Headphones,
      color: 'text-purple-600 bg-purple-50 border-purple-200',
      titleEn: 'Friendly Lebanese Support',
      titleAr: 'خدمة عملاء مباشرة 70 773 067',
      descEn:
        'Need advice before purchasing? Reach our experienced technicians directly via call or WhatsApp at 70 773 067.',
      descAr:
        'استشارة تقنية صادقة وسريعة لاختيار الجهاز والملحقات المناسبة لميزانيتك واحتياجاتك عبر الهاتف أو واتساب على 70 773 067.',
    },
  ];

  return (
    <section className="py-16 md:py-20 bg-white dark:bg-[#0A0F1D] border-b border-[#DCE5F0] dark:border-[#1E293B] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {trustPoints.map((item, idx) => (
            <ScrollReveal key={idx} index={idx} className="h-full">
              <SpatialTiltCard maxTilt={4.5} scaleOnHover={1.015} glowColor="rgba(0, 122, 255, 0.14)" className="rounded-2xl h-full">
                <div
                  className="h-full p-6 rounded-2xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] shadow-xs hover:shadow-[0_10px_26px_-4px_rgba(0,122,255,0.14)] transition-all flex flex-col justify-between"
                >
                  <div>
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center border dark:bg-[#0F1B33] dark:border-[#1E3A5F] mb-4 ${item.color}`}
                    >
                      <item.icon className="w-6 h-6" />
                    </div>
                    <h3 className="font-bold text-[#172033] dark:text-[#F8FAFC] text-base mb-2">
                      {lang === 'ar' ? item.titleAr : item.titleEn}
                    </h3>
                    <p className="text-xs text-[#64748B] dark:text-slate-300 leading-relaxed">
                      {lang === 'ar' ? item.descAr : item.descEn}
                    </p>
                  </div>

                  <div className="pt-4 mt-4 border-t border-[#DCE5F0] dark:border-[#1E293B] flex items-center gap-1.5 text-[11px] font-semibold text-[#16A34A] dark:text-emerald-400">
                    <Check className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'معتمد رسمياً' : 'Verified Standard'}</span>
                  </div>
                </div>
              </SpatialTiltCard>
            </ScrollReveal>
          ))}
        </div>

        {/* Chouf Online Store & Nationwide Delivery Hub */}
        <div className="mt-12 p-6 sm:p-8 rounded-3xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] flex flex-col lg:flex-row items-center justify-between gap-6 shadow-xs">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full overflow-hidden bg-[#000000] p-[2px] border border-[#1E3A5F]/85 ring-1 ring-[#007AFF]/35 shadow-[0_0_14px_rgba(0,122,255,0.25)] flex items-center justify-center flex-shrink-0">
              <LazyImage
                src={resolveStoreLogoUrl(storeSettings.logoUrl)}
                alt={storeSettings.storeName || 'ON ALAA STORE'}
                width={56}
                height={56}
                wrapperClassName="w-full h-full rounded-full overflow-hidden"
                className="w-full h-full rounded-full object-contain object-center"
              />
            </div>
            <div>
              <span className="text-[11px] font-bold text-[#007AFF] dark:text-[#38BDF8] tracking-wider uppercase">
                {lang === 'ar' ? 'متجر إلكتروني — مقره الشوف' : 'ONLINE TECH STORE — BASED IN CHOUF'}
              </span>
              <h4 className="text-lg sm:text-xl font-bold text-[#172033] dark:text-[#F8FAFC]">
                {lang === 'ar' ? 'التوصيل متاح لجميع مناطق لبنان 🚚' : 'Delivery Available to All Lebanon 🚚'}
              </h4>
              <p className="text-xs text-[#64748B] dark:text-slate-300 mt-0.5">
                {lang === 'ar' ? storeSettings.openingHoursAr : storeSettings.openingHoursEn}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="https://wa.me/96170773067"
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-colors cursor-pointer flex items-center gap-2"
            >
              <span>{lang === 'ar' ? 'طلب فوري عبر واتساب' : 'Order via WhatsApp'}</span>
            </a>
            <a
              href="tel:70773067"
              className="px-5 py-2.5 rounded-xl bg-white dark:bg-[#0A0F1D] hover:bg-[#EAF3FF] dark:hover:bg-[#162038] text-[#172033] dark:text-[#F8FAFC] font-bold text-xs border border-[#DCE5F0] dark:border-[#1E293B] transition-colors"
            >
              70 773 067
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};
