import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import { backgroundMediaStyle } from '../../../../shared/media/backgroundMediaStyle';
import React from 'react';
import './TrustedPartnerSection.css';
import { CmsHeading, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const TrustedPartnerSection = ({ image }) => {
  const section = useCmsSection('trusted_partner');
  if (section && !section.enabled) return null;
  return (
    <section className="trusted-partner-section" style={section ? backgroundMediaStyle(section.media.background) : undefined}>
      <div className="trusted-partner-container">
        <div className="trusted-partner-content">
          <span className="trusted-partner-label">{section?.content.eyebrow ?? 'Who We Are'}</span>
          <h2 className="trusted-partner-title">
           {section ? <CmsHeading heading={section.content.heading} segmentClasses={{ 0: 'text-red' }} /> : <><span className="text-red">Your Trusted MEP</span><br />Engineering Partner</>}
          </h2>
          <p className="trusted-partner-description">
            {section?.content.paragraphs[0] ?? 'Al Masaya Electro Mechanical Company is a UAE-based MEP contracting company specializing in end-to-end MEP services. We collaborate closely with developers, consultants, contractors, and building owners to deliver reliable MEP systems that ensure long-term success and accuracy standards.'}
          </p>
          <p className="trusted-partner-description">
            {section?.content.paragraphs[1] ?? 'Our team of skilled engineers, supervisors, and technicians ensures your project is executed with precision — from design, procurement and delivery to installation, testing, and final handover.'}
          </p>
        </div>
        <div className="trusted-partner-image-wrapper">
          <ResponsiveImage src={section ? section.media.primary : image} alt={section?.media.primary.alt ?? 'MEP Engineer'} className="trusted-partner-image" />
        </div>
      </div>
    </section>
  );
};

export default TrustedPartnerSection;
