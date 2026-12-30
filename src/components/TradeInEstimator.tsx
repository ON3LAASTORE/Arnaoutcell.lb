import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  BatteryCharging,
  Box,
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { WhatsApp3DIcon } from './icons/ThreeDIcons';
import { formatLbpNumber } from '../utils/currencyRateHelpers';
import {
  ALL_TRADE_IN_STORAGES,
  TRADE_IN_BATTERY_OPTIONS,
  TRADE_IN_BRANDS,
  TRADE_IN_CONDITIONS,
  TRADE_IN_ISSUES,
  TradeInBatteryHealth,
  TradeInBrand,
  TradeInCondition,
  TradeInIssueKey,
  TradeInStorage,
  buildTradeInShareText,
  buildTradeInWhatsAppUrl,
  calculateTradeInEstimate,
  calculateUpgradeSummary,
  filterEligibleUpgradePhones,
  filterTradeInDevices,
  findTradeInDeviceById,
  getDefaultStorageForDevice,
} from '../utils/tradeInHelpers';

const DEFAULT_DEVICE_ID = 'iphone-15-pro-max';

export const TradeInEstimator: React.FC = () => {
  const { lang, products, lbpRate, storeSettings, setCurrentView, viewProductDetail } = useShop();
  const isArabic = lang === 'ar';

  const [brand, setBrand] = useState<TradeInBrand>('Apple');
  const [deviceQuery, setDeviceQuery] = useState('');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(DEFAULT_DEVICE_ID);
  const [customDeviceName, setCustomDeviceName] = useState('');
  const [customEstimatedValueUsd, setCustomEstimatedValueUsd] = useState<string>('280');
  const [storage, setStorage] = useState<TradeInStorage>('256GB');
  const [condition, setCondition] = useState<TradeInCondition>('good');
  const [batteryHealth, setBatteryHealth] = useState<TradeInBatteryHealth>('80-89');
  const [issues, setIssues] = useState<TradeInIssueKey[]>([]);
  const [hasOriginalBox, setHasOriginalBox] = useState<boolean>(true);

  // Upgrade comparison state
  const [upgradeMode, setUpgradeMode] = useState<'catalog' | 'custom' | 'none'>('catalog');
  const [upgradeSearch, setUpgradeSearch] = useState('');
  const [selectedUpgradeId, setSelectedUpgradeId] = useState<string | null>(null);
  const [customUpgradeName, setCustomUpgradeName] = useState('');
  const [customUpgradePrice, setCustomUpgradePrice] = useState<string>('1190');

  const [copiedState, setCopiedState] = useState<'idle' | 'copied' | 'error'>('idle');

  const filteredDevices = useMemo(
    () => filterTradeInDevices({ brand, query: deviceQuery }),
    [brand, deviceQuery]
  );

  const selectedDevice = useMemo(
    () => (brand === 'Other' ? null : findTradeInDeviceById(selectedDeviceId)),
    [brand, selectedDeviceId]
  );

  const availableStorages = useMemo<readonly TradeInStorage[]>(
    () => (selectedDevice ? selectedDevice.storages : ALL_TRADE_IN_STORAGES),
    [selectedDevice]
  );

  const estimateInput = useMemo(
    () => ({
      brand,
      deviceId: brand === 'Other' ? null : selectedDeviceId,
      customDeviceName,
      customEstimatedValueUsd: Number(customEstimatedValueUsd) || 220,
      storage,
      condition,
      batteryHealth,
      issues,
      hasOriginalBox,
    }),
    [
      brand,
      selectedDeviceId,
      customDeviceName,
      customEstimatedValueUsd,
      storage,
      condition,
      batteryHealth,
      issues,
      hasOriginalBox,
    ]
  );

  const estimate = useMemo(
    () => calculateTradeInEstimate(estimateInput, lbpRate),
    [estimateInput, lbpRate]
  );

  const upgradeOptions = useMemo(
    () => filterEligibleUpgradePhones(products, lbpRate, upgradeSearch),
    [products, lbpRate, upgradeSearch]
  );

  const allUpgradeOptions = useMemo(
    () => filterEligibleUpgradePhones(products, lbpRate),
    [products, lbpRate]
  );

  const effectiveSelectedUpgradeId = useMemo(() => {
    if (selectedUpgradeId && allUpgradeOptions.some((p) => p.id === selectedUpgradeId)) {
      return selectedUpgradeId;
    }
    return allUpgradeOptions[0]?.id ?? null;
  }, [selectedUpgradeId, allUpgradeOptions]);

  const selectedUpgradeProduct = useMemo(
    () => allUpgradeOptions.find((p) => p.id === effectiveSelectedUpgradeId) ?? null,
    [allUpgradeOptions, effectiveSelectedUpgradeId]
  );

  const activeUpgradeName = useMemo(() => {
    if (upgradeMode === 'none') return null;
    if (upgradeMode === 'custom') {
      return customUpgradeName.trim() || (isArabic ? 'هاتف جديد مخصص' : 'Custom Upgrade Phone');
    }
    if (!selectedUpgradeProduct) return null;
    return isArabic ? selectedUpgradeProduct.titleAr : selectedUpgradeProduct.title;
  }, [upgradeMode, customUpgradeName, selectedUpgradeProduct, isArabic]);

  const activeUpgradePriceUsd = useMemo(() => {
    if (upgradeMode === 'none') return null;
    if (upgradeMode === 'custom') {
      const val = Number(customUpgradePrice);
      return Number.isFinite(val) && val > 0 ? val : null;
    }
    return selectedUpgradeProduct?.priceUsd ?? null;
  }, [upgradeMode, customUpgradePrice, selectedUpgradeProduct]);

  const upgradeSummary = useMemo(() => {
    if (!activeUpgradePriceUsd || activeUpgradePriceUsd <= 0) return null;
    return calculateUpgradeSummary({
      upgradePriceUsd: activeUpgradePriceUsd,
      estimate,
      lbpRate,
    });
  }, [activeUpgradePriceUsd, estimate, lbpRate]);

  const whatsappUrl = useMemo(
    () =>
      buildTradeInWhatsAppUrl({
        input: estimateInput,
        estimate,
        upgradeDeviceName: activeUpgradeName,
        upgradePriceUsd: activeUpgradePriceUsd,
        lang,
        whatsappNumber: storeSettings.whatsapp || storeSettings.phone || '96170773067',
      }),
    [estimateInput, estimate, activeUpgradeName, activeUpgradePriceUsd, lang, storeSettings]
  );

  const handleSelectBrand = (nextBrand: TradeInBrand) => {
    setBrand(nextBrand);
    setDeviceQuery('');
    if (nextBrand === 'Other') {
      setSelectedDeviceId(null);
      return;
    }
    const list = filterTradeInDevices({ brand: nextBrand });
    const first = list[0] ?? null;
    setSelectedDeviceId(first ? first.id : null);
    if (first) {
      setStorage(getDefaultStorageForDevice(first));
    }
  };

  const handleSelectDevice = (id: string) => {
    setSelectedDeviceId(id);
    const dev = findTradeInDeviceById(id);
    if (dev && !dev.storages.includes(storage)) {
      setStorage(dev.baseStorage);
    }
  };

  const handleToggleIssue = (key: TradeInIssueKey) => {
    setIssues((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleReset = () => {
    setBrand('Apple');
    setDeviceQuery('');
    setSelectedDeviceId(DEFAULT_DEVICE_ID);
    setCustomDeviceName('');
    setCustomEstimatedValueUsd('280');
    setStorage('256GB');
    setCondition('good');
    setBatteryHealth('80-89');
    setIssues([]);
    setHasOriginalBox(true);
    setUpgradeMode('catalog');
    setUpgradeSearch('');
    setSelectedUpgradeId(null);
    setCustomUpgradeName('');
    setCustomUpgradePrice('1190');
    setCopiedState('idle');
  };

  const handleCopyEstimate = async () => {
    const text = buildTradeInShareText({
      input: estimateInput,
      estimate,
      upgradeDeviceName: activeUpgradeName,
      upgradePriceUsd: activeUpgradePriceUsd,
      lang,
    });
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedState('copied');
      } else {
        setCopiedState('error');
      }
    } catch {
      setCopiedState('error');
    }
    window.setTimeout(() => setCopiedState('idle'), 2400);
  };

  const activeConditionMeta =
    TRADE_IN_CONDITIONS.find((c) => c.id === condition) || TRADE_IN_CONDITIONS[1];

  return (
    <div data-testid="trade-in-estimator" className="w-full">
      {/* Header Intro */}
      <header className="max-w-3xl mb-10 sm:mb-12">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-[#007AFF] dark:text-[#38BDF8] mb-3">
          <ArrowLeftRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{isArabic ? 'برنامج الاستبدال والترقية · لبنان' : 'Trade-In & Upgrade Estimator · Lebanon'}</span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-[#172033] dark:text-[#F8FAFC] leading-[1.08]">
          {isArabic ? 'احسب قيمة هاتفك الحالي نحو الترقية' : 'Calculate your phone’s trade-in value'}
        </h1>
        <p className="mt-3 text-sm sm:text-base text-[#475569] dark:text-[#94A3B8] leading-relaxed max-w-2xl">
          {isArabic
            ? 'اختر طراز جهازك، سعته، وحالته للحصول على تقدير فوري بالدولار والليرة اللبنانية، واحسب الفرق مباشرة نحو أي هاتف جديد من ON ALAA STORE.'
            : 'Select your current device, storage, and condition for an instant USD and LBP valuation — then apply it directly toward your next upgrade at ON ALAA STORE.'}
        </p>
      </header>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left Column: Interactive Configuration Steps */}
        <div className="lg:col-span-7 space-y-10 min-w-0">
          {/* STEP 01: Device Selection */}
          <section aria-labelledby="step-device-heading" className="space-y-5">
            <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-[#DCE5F0] dark:border-[#1E293B]">
              <h2
                id="step-device-heading"
                className="text-lg sm:text-xl font-bold text-[#172033] dark:text-[#F8FAFC] tracking-tight"
              >
                <span dir="ltr" className="inline-block text-[#007AFF] dark:text-[#38BDF8] font-mono text-sm me-2">01.</span>
                {isArabic ? 'جهازك الحالي' : 'Your current device'}
              </h2>
              <span className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">
                {brand === 'Other'
                  ? isArabic ? 'إدخال يدوي' : 'Custom model'
                  : `${filteredDevices.length} ${isArabic ? 'طراز' : 'models'}`}
              </span>
            </div>

            {/* Brand Selector */}
            <div
              role="group"
              aria-label={isArabic ? 'اختر الشركة المصنعة' : 'Select phone brand'}
              className="flex flex-wrap gap-2"
            >
              {TRADE_IN_BRANDS.map((b) => {
                const isActive = brand === b;
                const label = b === 'Other' ? (isArabic ? 'أخرى' : 'Other') : b;
                return (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleSelectBrand(b)}
                    className={`min-h-[40px] px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                      isActive
                        ? 'bg-[#172033] text-white dark:bg-[#007AFF] dark:text-white shadow-xs'
                        : 'bg-[#F5F8FC] text-[#334155] hover:bg-[#EAF3FF] hover:text-[#007AFF] dark:bg-[#111A2E] dark:text-slate-300 dark:hover:bg-[#18243E] border border-[#DCE5F0] dark:border-[#1E293B]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {brand === 'Other' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-device-name"
                    className="block text-xs font-semibold text-[#475569] dark:text-slate-300"
                  >
                    {isArabic ? 'اسم الهاتف والطراز' : 'Phone brand & model'}
                  </label>
                  <input
                    id="custom-device-name"
                    type="text"
                    value={customDeviceName}
                    onChange={(e) => setCustomDeviceName(e.target.value)}
                    placeholder={isArabic ? 'مثال: Huawei Pura 70 Pro' : 'e.g. Huawei Pura 70 Pro'}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] text-sm text-[#172033] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-device-value"
                    className="block text-xs font-semibold text-[#475569] dark:text-slate-300"
                  >
                    {isArabic ? 'متوسط سعر المستعمل في السوق (USD)' : 'Typical used market value (USD)'}
                  </label>
                  <input
                    id="custom-device-value"
                    type="number"
                    min={40}
                    max={2000}
                    step={10}
                    dir="ltr"
                    value={customEstimatedValueUsd}
                    onChange={(e) => setCustomEstimatedValueUsd(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] text-sm text-[#172033] dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Search input */}
                <div className="relative">
                  <label htmlFor="trade-in-model-search" className="sr-only">
                    {isArabic ? 'ابحث عن طراز هاتفك' : 'Search your phone model'}
                  </label>
                  <Search
                    className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="trade-in-model-search"
                    type="search"
                    value={deviceQuery}
                    onChange={(e) => setDeviceQuery(e.target.value)}
                    placeholder={
                      isArabic
                        ? `ابحث ضمن أجهزة ${brand}...`
                        : `Search ${brand} models (e.g. 15 Pro Max, S24 Ultra)...`
                    }
                    className="w-full min-h-[44px] ps-10 pe-10 rounded-xl bg-[#F5F8FC] dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] text-sm text-[#172033] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#007AFF] focus:bg-white dark:focus:bg-[#111A2E]"
                  />
                  {deviceQuery && (
                    <button
                      type="button"
                      onClick={() => setDeviceQuery('')}
                      aria-label={isArabic ? 'مسح البحث' : 'Clear model search'}
                      className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white absolute top-1/2 -translate-y-1/2 end-2.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Model Selection Grid */}
                {filteredDevices.length === 0 ? (
                  <div className="py-8 px-4 rounded-2xl border border-dashed border-[#DCE5F0] dark:border-[#1E293B] text-center space-y-3">
                    <p className="text-sm text-[#475569] dark:text-[#94A3B8]">
                      {isArabic
                        ? `لم نجد طرازاً مطابقاً لـ "${deviceQuery}".`
                        : `No ${brand} models matched "${deviceQuery}".`}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDeviceQuery('')}
                        className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-white hover:border-[#007AFF] cursor-pointer"
                      >
                        {isArabic ? 'عرض كل الطرازات' : 'Show all models'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomDeviceName(deviceQuery);
                          setBrand('Other');
                          setSelectedDeviceId(null);
                        }}
                        className="px-4 py-2 rounded-lg text-xs font-semibold text-[#007AFF] dark:text-[#38BDF8] hover:underline cursor-pointer"
                      >
                        {isArabic ? 'أدخل طرازاً مخصصاً ←' : 'Enter custom model →'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    role="group"
                    aria-label={isArabic ? 'قائمة الطرازات' : 'Phone models'}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[320px] overflow-y-auto pe-1"
                  >
                    {filteredDevices.map((dev) => {
                      const isSelected = selectedDeviceId === dev.id;
                      return (
                        <button
                          key={dev.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => handleSelectDevice(dev.id)}
                          className={`min-h-[54px] px-4 py-3 rounded-xl border text-start transition-all cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                            isSelected
                              ? 'border-[#007AFF] bg-[#EAF3FF]/70 dark:bg-[#007AFF]/15 text-[#172033] dark:text-white'
                              : 'border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#0E1726] hover:border-[#93C5FD] dark:hover:border-[#38BDF8]/60 text-[#172033] dark:text-slate-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold truncate" dir="ltr">
                              {dev.name}
                            </div>
                            <div className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 tabular-nums">
                              {dev.year} · {dev.baseStorage}
                            </div>
                          </div>
                          <div className="shrink-0 text-end">
                            <span
                              className={`text-xs font-bold tabular-nums ${
                                isSelected
                                  ? 'text-[#007AFF] dark:text-[#38BDF8]'
                                  : 'text-[#475569] dark:text-slate-300'
                              }`}
                            >
                              {isArabic ? 'حتى' : 'up to'}{' '}
                              <span dir="ltr" className="inline-block">
                                ${dev.baseValueUsd}
                              </span>
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* STEP 02: Storage & Battery Health */}
          <section aria-labelledby="step-specs-heading" className="space-y-6">
            <div className="pb-3 border-b border-[#DCE5F0] dark:border-[#1E293B]">
              <h2
                id="step-specs-heading"
                className="text-lg sm:text-xl font-bold text-[#172033] dark:text-[#F8FAFC] tracking-tight"
              >
                <span dir="ltr" className="inline-block text-[#007AFF] dark:text-[#38BDF8] font-mono text-sm me-2">02.</span>
                {isArabic ? 'سعة التخزين وصحة البطارية' : 'Storage & battery health'}
              </h2>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
                {isArabic ? 'سعة التخزين' : 'Storage capacity'}
              </div>
              <div
                role="group"
                aria-label={isArabic ? 'اختر سعة التخزين' : 'Select storage capacity'}
                className={`grid gap-2.5 ${
                  availableStorages.length === 2
                    ? 'grid-cols-2'
                    : availableStorages.length === 3
                      ? 'grid-cols-3'
                      : 'grid-cols-2 sm:grid-cols-4'
                }`}
              >
                {availableStorages.map((cap) => {
                  const isActive = storage === cap;
                  return (
                    <button
                      key={cap}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setStorage(cap)}
                      dir="ltr"
                      className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-bold tabular-nums transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                        isActive
                          ? 'border-[#007AFF] bg-[#EAF3FF] text-[#0051D5] dark:bg-[#007AFF]/20 dark:text-[#38BDF8]'
                          : 'border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#0E1726] text-[#172033] dark:text-slate-200 hover:border-[#93C5FD]'
                      }`}
                    >
                      {cap}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
                <BatteryCharging className="w-4 h-4 text-[#007AFF] dark:text-[#38BDF8]" aria-hidden="true" />
                <span>{isArabic ? 'صحة البطارية القصوى' : 'Maximum battery health'}</span>
              </div>
              <div
                role="group"
                aria-label={isArabic ? 'اختر صحة البطارية' : 'Select battery health'}
                className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
              >
                {TRADE_IN_BATTERY_OPTIONS.map((opt) => {
                  const isActive = batteryHealth === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setBatteryHealth(opt.id)}
                      className={`min-h-[60px] p-3 rounded-xl border text-start transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                        isActive
                          ? 'border-[#007AFF] bg-[#EAF3FF]/70 dark:bg-[#007AFF]/15'
                          : 'border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#0E1726] hover:border-[#93C5FD]'
                      }`}
                    >
                      <div
                        dir={opt.id === 'unknown' ? undefined : 'ltr'}
                        className={`text-sm font-bold tabular-nums ${
                          isActive
                            ? 'text-[#0051D5] dark:text-[#38BDF8]'
                            : 'text-[#172033] dark:text-white'
                        }`}
                      >
                        {isArabic ? opt.labelAr : opt.labelEn}
                      </div>
                      <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5 leading-snug">
                        {isArabic ? opt.descriptionAr : opt.descriptionEn}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* STEP 03: Physical Condition & Functional Checks */}
          <section aria-labelledby="step-condition-heading" className="space-y-6">
            <div className="pb-3 border-b border-[#DCE5F0] dark:border-[#1E293B]">
              <h2
                id="step-condition-heading"
                className="text-lg sm:text-xl font-bold text-[#172033] dark:text-[#F8FAFC] tracking-tight"
              >
                <span dir="ltr" className="inline-block text-[#007AFF] dark:text-[#38BDF8] font-mono text-sm me-2">03.</span>
                {isArabic ? 'الحالة الخارجية والفحص الوظيفي' : 'Condition & functional checks'}
              </h2>
            </div>

            <div
              role="group"
              aria-label={isArabic ? 'اختر الحالة الخارجية' : 'Select cosmetic condition'}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              {TRADE_IN_CONDITIONS.map((opt) => {
                const isActive = condition === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setCondition(opt.id)}
                    className={`min-h-[82px] p-4 rounded-xl border text-start transition-all cursor-pointer flex items-start justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                      isActive
                        ? 'border-[#007AFF] bg-[#EAF3FF]/70 dark:bg-[#007AFF]/15'
                        : 'border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#0E1726] hover:border-[#93C5FD]'
                    }`}
                  >
                    <div>
                      <div
                        className={`text-sm font-bold ${
                          isActive
                            ? 'text-[#0051D5] dark:text-[#38BDF8]'
                            : 'text-[#172033] dark:text-white'
                        }`}
                      >
                        {isArabic ? opt.labelAr : opt.labelEn}
                      </div>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 leading-relaxed">
                        {isArabic ? opt.descriptionAr : opt.descriptionEn}
                      </p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                        isActive
                          ? 'bg-[#007AFF] border-[#007AFF] text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {isActive && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Functional Issues Checklist */}
            <div className="space-y-3 pt-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
                  {isArabic ? 'هل توجد أي من الملاحظات التالية؟ (اختياري)' : 'Any functional issues to report? (Optional)'}
                </span>
                {issues.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setIssues([])}
                    className="text-xs font-medium text-[#007AFF] dark:text-[#38BDF8] hover:underline cursor-pointer"
                  >
                    {isArabic ? 'إزالة التحديد' : 'Clear all'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {TRADE_IN_ISSUES.map((issue) => {
                  const checked = issues.includes(issue.id);
                  return (
                    <button
                      key={issue.id}
                      type="button"
                      aria-pressed={checked}
                      onClick={() => handleToggleIssue(issue.id)}
                      className={`min-h-[56px] px-3.5 py-2.5 rounded-xl border text-start transition-all cursor-pointer flex items-start gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                        checked
                          ? 'border-amber-500/70 bg-amber-50/70 dark:bg-amber-950/25'
                          : 'border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#0E1726] hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded mt-0.5 border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'bg-amber-600 border-amber-600 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#172033] dark:text-slate-100 leading-snug">
                          {isArabic ? issue.labelAr : issue.labelEn}
                        </div>
                        <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5 leading-snug">
                          {isArabic ? issue.descriptionAr : issue.descriptionEn}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Original Box & Charger Bonus */}
            <button
              type="button"
              aria-pressed={hasOriginalBox}
              onClick={() => setHasOriginalBox((prev) => !prev)}
              className={`w-full min-h-[56px] px-4 py-3 rounded-xl border text-start transition-all cursor-pointer flex items-center justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                hasOriginalBox
                  ? 'border-emerald-500/60 bg-emerald-50/60 dark:bg-emerald-950/20'
                  : 'border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#0E1726] hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Box
                  className={`w-5 h-5 shrink-0 ${
                    hasOriginalBox
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#172033] dark:text-white">
                    {isArabic ? 'يتوفر الصندوق والشاحن الأصلي' : 'Includes original box & charger'}
                  </div>
                  <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    {isArabic
                      ? 'يضيف قيمة إضافية للأجهزة بحالة جيدة أو كالجديد'
                      : 'Adds up to +$20 bonus for Mint, Good, or Fair phones'}
                  </div>
                </div>
              </div>
              <span
                aria-hidden="true"
                className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                  hasOriginalBox
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              >
                {hasOriginalBox && <Check className="w-3.5 h-3.5" />}
              </span>
            </button>
          </section>

          {/* STEP 04: Upgrade Target Picker */}
          <section aria-labelledby="step-upgrade-heading" className="space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3 border-b border-[#DCE5F0] dark:border-[#1E293B]">
              <h2
                id="step-upgrade-heading"
                className="text-lg sm:text-xl font-bold text-[#172033] dark:text-[#F8FAFC] tracking-tight"
              >
                <span dir="ltr" className="inline-block text-[#007AFF] dark:text-[#38BDF8] font-mono text-sm me-2">04.</span>
                {isArabic ? 'الهاتف الذي تريد الترقية إليه' : 'Choose your upgrade target'}
              </h2>
              <div
                role="tablist"
                aria-label={isArabic ? 'طريقة اختيار الترقية' : 'Upgrade selection mode'}
                className="inline-flex items-center p-1 rounded-lg bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B]"
              >
                {(
                  [
                    { id: 'catalog', labelEn: 'Store catalog', labelAr: 'من المتجر' },
                    { id: 'custom', labelEn: 'Custom price', labelAr: 'سعر مخصص' },
                    { id: 'none', labelEn: 'Value only', labelAr: 'تقييم فقط' },
                  ] as const
                ).map((tab) => {
                  const active = upgradeMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setUpgradeMode(tab.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-[#1E293B] text-[#172033] dark:text-white shadow-xs'
                          : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-white'
                      }`}
                    >
                      {isArabic ? tab.labelAr : tab.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>

            {upgradeMode === 'catalog' && (
              <div className="space-y-3">
                <div className="relative">
                  <label htmlFor="upgrade-phone-search" className="sr-only">
                    {isArabic ? 'ابحث عن هاتف للترقية' : 'Search upgrade phone'}
                  </label>
                  <Search
                    className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="upgrade-phone-search"
                    type="search"
                    value={upgradeSearch}
                    onChange={(e) => setUpgradeSearch(e.target.value)}
                    placeholder={
                      isArabic
                        ? 'ابحث عن الجهاز الجديد المتوفر في المتجر...'
                        : 'Search in-stock devices in our catalog...'
                    }
                    className="w-full min-h-[44px] ps-10 pe-10 rounded-xl bg-[#F5F8FC] dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] text-sm text-[#172033] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#007AFF] focus:bg-white dark:focus:bg-[#111A2E]"
                  />
                  {upgradeSearch && (
                    <button
                      type="button"
                      onClick={() => setUpgradeSearch('')}
                      aria-label={isArabic ? 'مسح بحث الترقية' : 'Clear upgrade search'}
                      className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white absolute top-1/2 -translate-y-1/2 end-2.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {upgradeOptions.length === 0 ? (
                  <div className="py-6 px-4 rounded-xl border border-dashed border-[#DCE5F0] dark:border-[#1E293B] text-center space-y-2">
                    <p className="text-sm text-[#475569] dark:text-[#94A3B8]">
                      {isArabic
                        ? 'لا توجد أجهزة مطابقة حالياً في الكتالوج.'
                        : 'No matching in-stock upgrade devices found.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setUpgradeMode('custom')}
                      className="text-xs font-semibold text-[#007AFF] dark:text-[#38BDF8] hover:underline cursor-pointer"
                    >
                      {isArabic ? 'أدخل سعر الترقية يدوياً ←' : 'Enter a custom upgrade price →'}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[300px] overflow-y-auto pe-1">
                    {upgradeOptions.slice(0, 12).map((phone) => {
                      const isSelected = effectiveSelectedUpgradeId === phone.id;
                      return (
                        <button
                          key={phone.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedUpgradeId(phone.id)}
                          className={`p-2.5 rounded-xl border text-start transition-all cursor-pointer flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                            isSelected
                              ? 'border-[#007AFF] bg-[#EAF3FF]/70 dark:bg-[#007AFF]/15'
                              : 'border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#0E1726] hover:border-[#93C5FD]'
                          }`}
                        >
                          <img
                            src={phone.imageUrl}
                            alt={isArabic ? phone.titleAr : phone.title}
                            loading="lazy"
                            className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-100 dark:border-slate-800 shrink-0 p-1"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-[#172033] dark:text-white truncate">
                              {isArabic ? phone.titleAr : phone.title}
                            </div>
                            <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5 flex items-center gap-1.5">
                              <span>{phone.brand}</span>
                              {phone.variantSummary && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{phone.variantSummary}</span>
                                </>
                              )}
                            </div>
                            <div
                              dir="ltr"
                              className="text-xs font-bold text-[#007AFF] dark:text-[#38BDF8] tabular-nums mt-0.5"
                            >
                              {phone.formattedPriceUsd}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {upgradeMode === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-upgrade-name"
                    className="block text-xs font-semibold text-[#475569] dark:text-slate-300"
                  >
                    {isArabic ? 'اسم الهاتف المستهدف' : 'Target phone name'}
                  </label>
                  <input
                    id="custom-upgrade-name"
                    type="text"
                    value={customUpgradeName}
                    onChange={(e) => setCustomUpgradeName(e.target.value)}
                    placeholder={isArabic ? 'مثال: iPhone 17 Pro 256GB' : 'e.g. iPhone 17 Pro 256GB'}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] text-sm text-[#172033] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-upgrade-price"
                    className="block text-xs font-semibold text-[#475569] dark:text-slate-300"
                  >
                    {isArabic ? 'سعر الهاتف الجديد (USD)' : 'Upgrade device price (USD)'}
                  </label>
                  <input
                    id="custom-upgrade-price"
                    type="number"
                    min={50}
                    max={5000}
                    step={10}
                    dir="ltr"
                    value={customUpgradePrice}
                    onChange={(e) => setCustomUpgradePrice(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] text-sm text-[#172033] dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
              </div>
            )}

            {upgradeMode === 'none' && (
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
                {isArabic
                  ? 'يعرض لك التقدير القيمة التقديرية لهاتفك الحالي فقط دون حساب فرق الترقية.'
                  : 'Showing your standalone trade-in credit estimate without comparing an upgrade device.'}
              </p>
            )}
          </section>
        </div>

        {/* Right Column: Sticky Live Valuation Summary */}
        <aside
          aria-label={isArabic ? 'ملخص تقييم الاستبدال' : 'Trade-in estimate summary'}
          className="lg:col-span-5 lg:sticky lg:top-24 min-w-0"
        >
          <div className="rounded-2xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] p-6 sm:p-7 space-y-6">
            {/* Live Value Header */}
            <div className="space-y-2 pb-5 border-b border-[#DCE5F0] dark:border-[#1E293B]">
              <div className="flex items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                <span className="font-semibold text-[#007AFF] dark:text-[#38BDF8]">
                  {isArabic ? estimate.gradeLabelAr : estimate.gradeLabelEn}
                </span>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-white transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isArabic ? 'إعادة ضبط' : 'Reset'}</span>
                </button>
              </div>

              <div className="text-sm font-medium text-[#475569] dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                <Smartphone className="w-4 h-4 text-[#007AFF] dark:text-[#38BDF8] shrink-0" aria-hidden="true" />
                <span dir="ltr" className="font-semibold text-[#172033] dark:text-white">
                  {estimate.deviceLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span dir="ltr">{storage}</span>
                <span aria-hidden="true">·</span>
                <span>{isArabic ? activeConditionMeta.labelAr : activeConditionMeta.labelEn}</span>
              </div>

              <div aria-live="polite" className="pt-2">
                <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {isArabic ? 'القيمة التقديرية للاستبدال' : 'Estimated trade-in credit'}
                </div>
                <motion.div
                  key={estimate.formattedRangeUsd}
                  initial={{ opacity: 0.55, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22 }}
                  data-testid="trade-in-estimate-range"
                  dir="ltr"
                  className="text-3xl sm:text-4xl font-black tracking-tight text-[#172033] dark:text-white tabular-nums mt-1"
                >
                  {estimate.formattedRangeUsd}
                </motion.div>
                <div className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span dir="ltr">
                    ≈ {formatLbpNumber(estimate.lowValueLbp)} – {formatLbpNumber(estimate.highValueLbp)}{' '}
                    {isArabic ? 'ل.ل' : 'L.L.'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr">1$ = {formatLbpNumber(estimate.lbpRateUsed)}</span>
                </div>
              </div>

              {estimate.isRecycleOnly && (
                <p className="text-xs text-amber-700 dark:text-amber-300 pt-2 leading-relaxed">
                  {isArabic
                    ? 'نظراً للأضرار المبلّغ عنها، يتم تأكيد القيمة النهائية بعد الفحص الفني المباشر للقطع الصالحة.'
                    : 'Due to reported damage, final value is confirmed after an in-person inspection for usable parts.'}
                </p>
              )}
            </div>

            {/* Upgrade Cost Breakdown */}
            {upgradeSummary && activeUpgradeName && (
              <div
                data-testid="trade-in-upgrade-summary"
                className="space-y-3 pb-5 border-b border-[#DCE5F0] dark:border-[#1E293B]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {isArabic ? 'الترقية المختارة' : 'Upgrade device'}
                    </div>
                    <div className="text-sm font-bold text-[#172033] dark:text-white truncate mt-0.5">
                      {activeUpgradeName}
                    </div>
                  </div>
                  {upgradeMode === 'catalog' && selectedUpgradeProduct && (
                    <button
                      type="button"
                      onClick={() => viewProductDetail(selectedUpgradeProduct.id, false)}
                      className="text-xs font-semibold text-[#007AFF] dark:text-[#38BDF8] hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <span>{isArabic ? 'عرض المنتج' : 'View'}</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* Coverage progress bar */}
                <div className="space-y-1.5">
                  <div className="h-2 w-full rounded-full bg-[#DCE5F0] dark:bg-[#1E293B] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#007AFF] dark:bg-[#38BDF8] transition-all duration-300"
                      style={{ width: `${Math.max(4, Math.min(100, upgradeSummary.savingsPercent))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                    <span>
                      {isArabic
                        ? `يغطي هاتفك ${upgradeSummary.savingsPercent}% من السعر`
                        : `Trade-in covers ${upgradeSummary.savingsPercent}% of price`}
                    </span>
                    <span dir="ltr">{upgradeSummary.formattedUpgradePriceUsd}</span>
                  </div>
                </div>

                <div className="space-y-2 pt-1 text-sm">
                  <div className="flex items-center justify-between gap-2 text-[#475569] dark:text-slate-300">
                    <span>{isArabic ? 'سعر الجهاز الجديد' : 'New device price'}</span>
                    <span dir="ltr" className="font-semibold tabular-nums text-[#172033] dark:text-white">
                      {upgradeSummary.formattedUpgradePriceUsd}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-400">
                    <span>{isArabic ? 'خصم الاستبدال (المتوسط)' : 'Est. trade-in credit'}</span>
                    <span dir="ltr" className="font-semibold tabular-nums">
                      −{estimate.formattedMidUsd}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 pt-2.5 border-t border-[#DCE5F0] dark:border-[#1E293B]">
                    <span className="font-bold text-[#172033] dark:text-white">
                      {upgradeSummary.isFullyCovered
                        ? isArabic ? 'رصيد متبقٍ لك' : 'Est. store credit left'
                        : isArabic ? 'الفرق التقديري للدفع' : 'Est. balance to pay'}
                    </span>
                    <div className="text-end">
                      <div
                        data-testid="trade-in-net-balance"
                        dir="ltr"
                        className={`text-xl font-black tabular-nums ${
                          upgradeSummary.isFullyCovered
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[#007AFF] dark:text-[#38BDF8]'
                        }`}
                      >
                        {upgradeSummary.isFullyCovered
                          ? `+${upgradeSummary.formattedStoreCreditUsd}`
                          : upgradeSummary.formattedNetBalanceRangeUsd}
                      </div>
                      <div dir="ltr" className="text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        ≈{' '}
                        {upgradeSummary.isFullyCovered
                          ? `${formatLbpNumber(upgradeSummary.storeCreditLbp)} ${isArabic ? 'ل.ل' : 'L.L.'}`
                          : `${formatLbpNumber(upgradeSummary.netBalanceMidLbp)} ${isArabic ? 'ل.ل' : 'L.L.'}`}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Itemized Valuation Breakdown */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
                {isArabic ? 'تفاصيل التقييم' : 'Valuation breakdown'}
              </div>
              <dl className="space-y-1.5 text-xs">
                {estimate.adjustments.map((line) => (
                  <div
                    key={line.key}
                    className="flex items-baseline justify-between gap-3 text-[#475569] dark:text-slate-300"
                  >
                    <dt className="min-w-0 truncate">
                      <span>{isArabic ? line.labelAr : line.labelEn}</span>
                      {(isArabic ? line.detailAr : line.detailEn) && (
                        <span className="text-[#64748B] dark:text-[#94A3B8]">
                          {' '}
                          · {isArabic ? line.detailAr : line.detailEn}
                        </span>
                      )}
                    </dt>
                    <dd
                      dir="ltr"
                      className={`shrink-0 font-semibold tabular-nums ${
                        line.key === 'base'
                          ? 'text-[#172033] dark:text-white'
                          : line.amountUsd > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : line.amountUsd < 0
                              ? 'text-[#64748B] dark:text-slate-400'
                              : 'text-[#64748B]'
                      }`}
                    >
                      {line.key === 'base'
                        ? `$${line.amountUsd}`
                        : line.amountUsd > 0
                          ? `+$${line.amountUsd}`
                          : line.amountUsd < 0
                            ? `−$${Math.abs(line.amountUsd)}`
                            : '$0'}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Primary Actions */}
            <div className="space-y-2.5 pt-1">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="trade-in-whatsapp-cta"
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-green-700 hover:from-emerald-700 hover:to-green-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md shadow-emerald-700/20 active:scale-[0.99]"
              >
                <WhatsApp3DIcon size={18} />
                <span>
                  {isArabic
                    ? 'تثبيت التقدير عبر واتساب (70773067)'
                    : 'Confirm quote on WhatsApp (70773067)'}
                </span>
              </a>

              <button
                type="button"
                data-testid="trade-in-copy-btn"
                onClick={handleCopyEstimate}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] text-[#172033] dark:text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {copiedState === 'copied' ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {isArabic ? 'تم نسخ التقدير بنجاح' : 'Estimate copied to clipboard'}
                    </span>
                  </>
                ) : copiedState === 'error' ? (
                  <span>{isArabic ? 'تعذّر النسخ، استخدم واتساب' : 'Copy unavailable — use WhatsApp'}</span>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-[#007AFF] dark:text-[#38BDF8]" aria-hidden="true" />
                    <span>{isArabic ? 'نسخ ملخص التقييم' : 'Copy estimate summary'}</span>
                  </>
                )}
              </button>
            </div>

            {/* Quiet Note + Warranty Link */}
            <div className="pt-2 border-t border-[#DCE5F0] dark:border-[#1E293B] text-[11px] text-[#64748B] dark:text-[#94A3B8] leading-relaxed space-y-1.5">
              <p>
                {isArabic
                  ? 'التقدير إرشادي ومبني على أسعار السوق في لبنان. يتم تثبيت السعر النهائي بعد فحص سريع لمدة 5 دقائق وتصفير البيانات بأمان.'
                  : 'Estimates reflect current Lebanon resale benchmarks. Final credit is confirmed after a quick 5-minute physical check and secure data wipe.'}
              </p>
              <button
                type="button"
                onClick={() => setCurrentView('warranty')}
                className="inline-flex items-center gap-1.5 font-semibold text-[#007AFF] dark:text-[#38BDF8] hover:underline cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isArabic ? 'تحقق من IMEI وكفالة جهازك أولاً' : 'Verify device IMEI & warranty first'}
                </span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
