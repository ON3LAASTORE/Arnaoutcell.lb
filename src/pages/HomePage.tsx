import React from 'react';
import { HeroSection } from '../components/HeroSection';
import { AllProductsHomeColumn } from '../components/AllProductsHomeColumn';
import { SpecialOffersColumn } from '../components/SpecialOffersColumn';
import { BundleAndSaveSection } from '../components/BundleAndSaveSection';
import { CategoryGrid } from '../components/CategoryGrid';
import { RecentlyViewedSection } from '../components/RecentlyViewedSection';
import { CustomerTrust } from '../components/CustomerTrust';
import { StoreLocatorSection } from '../components/StoreLocatorSection';
import { DeferredSection } from '../components/DeferredSection';
import { useShop } from '../context/ShopContext';

export const HomePage: React.FC = () => {
  const { recentlyViewedProducts } = useShop();

  return (
    <div className="min-h-[100dvh] w-full">
      <HeroSection />
      <AllProductsHomeColumn />
      <SpecialOffersColumn />
      <BundleAndSaveSection />
      <DeferredSection minHeight={640} rootMargin="800px 0px" sectionId="deferred-categories">
        <CategoryGrid />
      </DeferredSection>
      {recentlyViewedProducts.length > 0 && (
        <DeferredSection minHeight={280} rootMargin="700px 0px" sectionId="deferred-recently-viewed">
          <RecentlyViewedSection />
        </DeferredSection>
      )}
      <DeferredSection minHeight={380} rootMargin="700px 0px" sectionId="deferred-trust">
        <CustomerTrust />
      </DeferredSection>
      <DeferredSection minHeight={480} rootMargin="700px 0px" sectionId="deferred-locator">
        <StoreLocatorSection />
      </DeferredSection>
    </div>
  );
};
