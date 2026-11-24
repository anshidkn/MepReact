import { backgroundMediaStyle } from '../../../../shared/media/backgroundMediaStyle';
import React from 'react';
import './ContactHeroSection.css';
import { CmsHeading, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ContactHeroSection = ({ backgroundImage, title }) => {
  const section = useCmsSection('hero');
  if (section && !section.enabled) return null;
  return (
    <section 
      className="contact-hero-section"
      style={backgroundMediaStyle(section ? section.media.background : backgroundImage)}
    >
      <div className="contact-hero-overlay"></div>
      <div className="contact-hero-content">
        <h1 className="contact-hero-title">{section ? <CmsHeading heading={section.content.heading} /> : title}</h1>
      </div>
    </section>
  );
};

export default ContactHeroSection;
