import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from 'react';
import './AboutIntroSection.css';
import { CmsHeading, mediaUrl, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const AboutIntroSection = ({ image }) => {
  const section = useCmsSection('intro');
  if (section && !section.enabled) return null;
  return (
    <section className="about-intro-section">
      <div className="about-intro-container">
        <div className="about-intro-header">
          <span className="about-intro-label">{section?.content.eyebrow ?? 'About Al Masaya'}</span>
          <h2 className="about-intro-title">
            {section ? <CmsHeading heading={section.content.heading} /> : <>Engineering <span className="text-red">reliability, safety, and performance</span> for the UAE's growing infrastructure.</>}
          </h2>
          <p className="about-intro-description">
            {section?.content.body ?? 'Al Masaya Electro Mechanical Company is a professional MEP contracting company delivering end-to-end Mechanical, Electrical, Plumbing, Fire Fighting, and Low-Current engineering solutions across the UAE.'}
          </p>
        </div>

        <div className="about-intro-images">
          <div className="about-intro-image-wrapper">
            <ResponsiveImage src={section ? mediaUrl(section.media.primary) : image} alt={section?.media.primary.alt ?? 'MEP Engineers'} className="about-intro-image" />
          </div>
        </div>
      </div>
    </section>
  );
};

export default AboutIntroSection;
