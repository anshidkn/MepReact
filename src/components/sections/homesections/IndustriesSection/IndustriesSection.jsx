import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import { backgroundMediaStyle } from '../../../../shared/media/backgroundMediaStyle';
import React from 'react';
import './IndustriesSection.css';
import { CmsHeading, referenced, useCms, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const IndustriesSection = ({
  industrySlideImage1,
  industrySlideImage2,
  industrySlideImage3,
  industrySlideImage4
 }) => {
  const cms = useCms();
  const section = useCmsSection('industries');
  const industries = [
    {
      title: ["Residential Buildings &", "Compounds"],
      image: industrySlideImage1
    },
    {
      title: ["Commercial Buildings", "and Offices"],
      image: industrySlideImage2
    },
    {
      title: ["Retail &", "Showrooms"],
      image: industrySlideImage3
    },
    {
      title: ["Warehouses &", "Industrial Facilities"],
      image: industrySlideImage4
    },
    {
      title: ["Restaurants &", "Hospitality Spaces"],
      image: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600"
    },
    {
      title: ["Schools, Clinics &", "Healthcare Facilities"],
      image: "https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?w=600"
    }
  ];

  // Duplicate the array for seamless infinite scroll
  if (section && !section.enabled) return null;
  const cards = cms ? referenced(cms.collections.industries, section.recordRefs.industryIds).map((item) => ({ title: item.titleLines, image: item.image })) : industries;
  const duplicatedIndustries = [...cards, ...cards];

  return (
    <section className="industries-section" style={section ? backgroundMediaStyle(section.media.background) : undefined}>
      <div>
        <div className="container">
          {/* Section Header */}
          <div className="section-header">
            <h2>
              {section ? <CmsHeading heading={section.content.heading} emphasisClass="text-[#B20E29]" /> : <>Industries <span>We Serve</span></>}
            </h2>
            <p>
              {section?.content.body ?? "Our solutions support the UAE's growing infrastructure across multiple sectors."}
            </p>
          </div>
        </div>

        {/* Auto-scrolling Carousel */}
        <div className="industries-carousel-wrapper">
          <div className="industries-carousel-track">
            {duplicatedIndustries.map((industry, index) => (
              <div className="industry-card" key={index}>
                <div className="industry-card-image">
                  <ResponsiveImage src={industry.image} alt={industry.title.join(' ')} />
                </div>
                
                {/* Ribbon Label with Folded Corners */}
                <div className="industry-card-label-wrapper">
                  <div className="industry-card-label">
                    <div>
                      {industry.title.map((line, lineIndex) => (
                        <span key={lineIndex}>{line}</span>
                      ))}
                    </div>
                  </div>
                  <div className="industry-card-label-folds">
                    <div className="fold-left"></div>
                    <div className="fold-right"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default IndustriesSection;
