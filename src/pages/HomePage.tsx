import React from 'react';
import { HeroSection } from '../components/HeroSection';
import { SpecialOffersColumn } from '../components/SpecialOffersColumn';
import { CategoryGrid } from '../components/CategoryGrid';
import { BrandCarousel } from '../components/BrandCarousel';
import { RecentlyViewedSection } from '../components/RecentlyViewedSection';
import { VideoShowcase } from '../components/VideoShowcase';
import { ServiceSection } from '../components/ServiceSection';
import { CustomerTrust } from '../components/CustomerTrust';
import { TestimonialsSlider } from '../components/TestimonialsSlider';
import { StoreLocatorSection } from '../components/StoreLocatorSection';
import { DeferredSection } from '../components/DeferredSection';

export const HomePage: React.FC = () => {
  return (
    <div className="min-h-[100dvh] w-full">
      <HeroSection />
      <SpecialOffersColumn />
      <DeferredSection minHeight={640} rootMargin="900px 0px" sectionId="deferred-categories">
        <CategoryGrid />
      </DeferredSection>
      <DeferredSection minHeight={480} rootMargin="900px 0px" sectionId="deferred-brands">
        <BrandCarousel />
      </DeferredSection>
      <DeferredSection minHeight={360} rootMargin="900px 0px" sectionId="deferred-recently-viewed">
        <RecentlyViewedSection />
      </DeferredSection>
      <DeferredSection minHeight={480} rootMargin="900px 0px" sectionId="deferred-videos">
        <VideoShowcase />
      </DeferredSection>
      <DeferredSection minHeight={460} rootMargin="900px 0px" sectionId="deferred-services">
        <ServiceSection />
      </DeferredSection>
      <DeferredSection minHeight={420} rootMargin="900px 0px" sectionId="deferred-trust">
        <CustomerTrust />
      </DeferredSection>
      <DeferredSection minHeight={440} rootMargin="900px 0px" sectionId="deferred-testimonials">
        <TestimonialsSlider />
      </DeferredSection>
      <DeferredSection minHeight={520} rootMargin="900px 0px" sectionId="deferred-locator">
        <StoreLocatorSection />
      </DeferredSection>
    </div>
  );
};
