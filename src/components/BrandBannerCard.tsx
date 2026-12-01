import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Package } from 'lucide-react';
import {
  BrandShowcaseBannerItem,
  buildBrandCardMotionVariants,
} from '../utils/brandShowcaseHelpers';
import { LazyImage } from './LazyImage';
import {
  getBundledCategoryFallbackImage,
  LOCAL_SAFE_FALLBACK_ASSET,
} from '../utils/localAssetRecovery';

interface BrandBannerCardProps {
  item: BrandShowcaseBannerItem;
  onSelect: (brandName: string) => void;
  priority?: boolean;
  lang: 'en' | 'ar';
  enableSpringHover?: boolean;
}

export const BrandBannerCard: React.FC<BrandBannerCardProps> = ({
  item,
  onSelect,
  priority = false,
  lang,
  enableSpringHover = false,
}) => {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const shouldReduceMotion = Boolean(useReducedMotion());

  const motionVariants = useMemo(
    () =>
      buildBrandCardMotionVariants({
        lang,
        reducedMotion: shouldReduceMotion,
        enableSpringHover,
      }),
    [lang, shouldReduceMotion, enableSpringHover]
  );

  const springActive = enableSpringHover && !shouldReduceMotion;

  return (
    <motion.button
      type="button"
      data-testid="brand-banner-card"
      data-brand-name={item.displayName}
      data-spring-hover={springActive ? 'enabled' : 'disabled'}
      onClick={() => onSelect(item.displayName)}
      aria-label={item.ariaLabel}
      initial={springActive ? 'rest' : false}
      animate={springActive ? 'rest' : undefined}
      whileHover={springActive ? 'hover' : undefined}
      whileTap={springActive ? 'tap' : undefined}
      variants={springActive ? motionVariants.card : undefined}
      className={`group oaa-brand-banner text-start ${
        springActive ? 'oaa-brand-banner--spring' : ''
      }`}
    >
      {/* Left Side: Bold Brand Identity + Bottom-Left Navigation Arrow */}
      <div className="oaa-brand-info">
        <div>
          <h3 className="oaa-brand-heading">{item.displayName}</h3>
          {item.itemCount > 0 && (
            <span className="oaa-brand-count">
              {item.itemCount} {lang === 'ar' ? 'منتج' : 'Products'}
            </span>
          )}
        </div>

        <motion.span
          className="oaa-brand-arrow"
          aria-hidden="true"
          variants={springActive ? motionVariants.arrow : undefined}
        >
          <ArrowRight className="w-5 h-5 stroke-[2.1] rtl:rotate-180" />
        </motion.span>
      </div>

      {/* Right Side: Clean Cluster of Real Brand Product Photography */}
      <div className="oaa-brand-showcase">
        {item.productVisuals.map((visual, idx) => {
          const isFailed = Boolean(failedImages[visual.id]);
          const slotVariants = springActive
            ? motionVariants.getSlotVariants(idx)
            : undefined;
          return (
            <motion.div
              key={visual.id}
              variants={slotVariants}
              className={`oaa-brand-product-slot oaa-brand-product-slot--${idx + 1}`}
            >
              {!isFailed && visual.imageUrl ? (
                <LazyImage
                  src={visual.imageUrl}
                  fallbackCandidates={[
                    ...item.productVisuals
                      .map((v) => v.imageUrl)
                      .filter((u) => Boolean(u && u !== visual.imageUrl)),
                    ...(item.brand.logo ? [item.brand.logo] : []),
                    getBundledCategoryFallbackImage(item.displayName),
                    LOCAL_SAFE_FALLBACK_ASSET,
                  ]}
                  alt={visual.title}
                  width={240}
                  height={240}
                  responsiveSizes="(max-width: 640px) 96px, 140px"
                  priority={priority}
                  loading={priority ? 'eager' : 'lazy'}
                  onError={() =>
                    setFailedImages((prev) => ({
                      ...prev,
                      [visual.id]: true,
                    }))
                  }
                  wrapperClassName="w-full h-full flex items-center justify-center"
                  className="oaa-brand-product-img"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[#94A3B8]">
                  <Package className="w-6 h-6 opacity-60" />
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
    </motion.button>
  );
};
