import { optimizedImageUrl } from '../../../../shared/media/variants';
import React from 'react';
import './AboutHeroSection.css';
import { CmsHeading, mediaUrl, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const AboutHeroSection = ({ backgroundImage, title}) => {
  const section = useCmsSection('hero');
  if (section && !section.enabled) return null;
  return (
    <section 
      className="about-hero-section"
      style={{ backgroundImage: `url(${optimizedImageUrl(section ? mediaUrl(section.media.background) : backgroundImage)})` }}
    >
      <div className="about-hero-overlay"></div>
      <div className="about-hero-content">
        <h1 className="about-hero-title">{section ? <CmsHeading heading={section.content.heading} /> : title}</h1>
      </div>
    </section>
  );
};

export default AboutHeroSection;
