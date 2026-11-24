import { backgroundMediaStyle } from '../../../../shared/media/backgroundMediaStyle';
import React from 'react';
import './CareerHeroSection.css';
import { CmsHeading, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const CareerHeroSection = ({ backgroundImage, title }) => {
  const section = useCmsSection('hero');
  if (section && !section.enabled) return null;
  return (
    <section 
      className="career-hero-section"
      style={backgroundMediaStyle(section ? section.media.background : backgroundImage)}
    >
      <div className="career-hero-overlay"></div>
      <div className="career-hero-content">
        <h1 className="career-hero-title">{section ? <CmsHeading heading={section.content.heading} /> : title}</h1>
      </div>
    </section>
  );
};

export default CareerHeroSection;
