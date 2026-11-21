import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from 'react';
import './SafetyQualitySection.css';
import { CmsHeading, mediaUrl, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const SafetyQualitySection = ({ image }) => {
  const section = useCmsSection('safety_quality');
  if (section && !section.enabled) return null;
  return (
    <section className="safety-quality-section">
      <div className="safety-quality-container">
        <div className="safety-quality-image-wrapper">
          <ResponsiveImage src={section ? mediaUrl(section.media.primary) : image} alt={section?.media.primary.alt ?? 'Safety and Quality'} className="safety-quality-image" />
        </div>
        <div className="safety-quality-content">
          <h2 className="safety-quality-title">
            {section ? <CmsHeading heading={section.content.heading} segmentClasses={{ 1: 'text-red' }} /> : <>Safety & Quality<br /><span className="text-red">Commitment</span></>}
          </h2>
          <p className="safety-quality-description">
            {section?.content.body ?? 'Safety and quality are embedded in every stage of our operations. Al Masaya Electro Mechanical Company strictly follows UAE regulations, authority requirements, and international engineering standards. Our team undergoes regular training to ensure safe practices, proper documentation, and high-quality workmanship on every project.'}
          </p>
        </div>
      </div>
    </section>
  );
};

export default SafetyQualitySection;
