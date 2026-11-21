import { optimizedImageUrl } from '../../../../shared/media/variants';
import React from 'react';
import './ContactHeroSection.css';
import { CmsHeading, mediaUrl, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ContactHeroSection = ({ backgroundImage, title }) => {
  const section = useCmsSection('hero');
  if (section && !section.enabled) return null;
  return (
    <section 
      className="contact-hero-section"
      style={{ backgroundImage: `url(${optimizedImageUrl(section ? mediaUrl(section.media.background) : backgroundImage)})` }}
    >
      <div className="contact-hero-overlay"></div>
      <div className="contact-hero-content">
        <h1 className="contact-hero-title">{section ? <CmsHeading heading={section.content.heading} /> : title}</h1>
      </div>
    </section>
  );
};

export default ContactHeroSection;
