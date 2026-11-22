import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from 'react';
import CheckItem from '../../../CheckItem';
import './WhyChooseUsSection.css';
import { CmsHeading, mediaUrl, ordered, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const WhyChooseUsSection = ({ homeImage1, homeImage2 }) => {
  const section = useCmsSection('why_choose_us');
  const checkItems = [
    "Authority-Approved Work (DEWA, DCD, DM, SEWA, FEWA)",
    "Expert Engineers & Certified Technicians",
    "Transparent Communication & Daily Reporting",
    "Fast & On-Time Project Delivery",
    "100% Compliance with UAE Construction Standards",
    "Competitive Pricing Without Compromising Quality"
  ];

  if (section && !section.enabled) return null;
  const items = section ? ordered(section.content.items).map((item) => item.text) : checkItems;
  return (
    <section className="why-choose-section py-16 md:py-24">
      <div className="max-w-7xl mx-auto px-4">
        <div className="flex flex-col xl:flex-row gap-10 xl:gap-16">
          {/* Left - Content */}
          <div className="flex-1">
            <h2 className="text-3xl md:text-4xl xl:text-[clamp(30px,2.7vw,36px)] font-bold mb-10 leading-tight text-left">
              {section ? <CmsHeading heading={section.content.heading} segmentClasses={{ 0: 'text-[#B20E29] italic', 1: 'text-gray-900', 2: 'text-gray-900', 3: 'text-[#B20E29]' }} /> : <><span className="text-[#B20E29] italic">Why</span>{' '}<span className="text-gray-900">Builders, Consultants &</span><br /><span className="text-gray-900">Developers</span>{' '}<span className="text-[#B20E29]">Choose Us:</span></>}
            </h2>

            <div className="space-y-4">
              {items.map((item, index) => (
                <CheckItem key={index} text={item} />
              ))}
            </div>
          </div>

          {/* Right - Image Grid (Figma Style - Overlapping) */}
          <div className="flex-1 flex justify-center xl:justify-end">
            <div className="why-figma-grid">
              {/* Large top image with rounded TOP-RIGHT corner */}
              <div className="figma-img-large">
                <ResponsiveImage
                  src={section ? mediaUrl(section.media.primary) : homeImage1}
                  alt={section?.media.primary.alt ?? 'Engineers working'}
                />
              </div>

              {/* Bottom row - overlapping the large image */}
              <div className="figma-bottom-row">
                {/* Small overlapping image */}
                <div className="figma-img-small">
                  <ResponsiveImage
                    src={section ? mediaUrl(section.media.secondary) : homeImage2}
                    alt={section?.media.secondary.alt ?? 'Construction crane'}
                  />
                </div>

                {/* Red block */}
                <div className="figma-red-block"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default WhyChooseUsSection;
