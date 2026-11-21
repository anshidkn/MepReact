import { optimizedImageUrl } from '../../shared/media/variants';
import ResponsiveImage from '../../shared/media/ResponsiveImage';
import React from 'react';
import { Link } from 'react-router-dom';
import ctaBg from '../../assets/cta_bg.png';
import engineerImg from '../../assets/engineer.png';
import './CtaSection.css';
import { CmsHeading, mediaUrl, useCmsSection } from '../../features/publicCms/CmsRoute';

const CtaSection = () => {
  const section = useCmsSection('cta');
  if (section && !section.enabled) return null;
  return (
    <section 
      className="cta-section"
      style={{ backgroundImage: `url(${optimizedImageUrl(section ? mediaUrl(section.media.background) : ctaBg)})` }}
    >
      <div className="cta-container">
        <div className="cta-card">
          <div className="cta-image-wrapper">
            <ResponsiveImage
              src={section ? mediaUrl(section.media.illustration) : engineerImg}
              alt={section?.media.illustration.alt ?? 'MEP Engineer'}
              className="cta-image"
            />
          </div>

          <div className="cta-text">
            <h2 className="cta-title">
              {section ? <CmsHeading heading={section.content.heading} /> : 'Ready to Start Your Project With a Trusted MEP Partner?'}
            </h2>
            <p className="cta-description">
              {section?.content.body ?? 'Our expert team is here to plan, design, and execute your MEP requirements with precision and care.'}
            </p>

            <div className="cta-buttons">
              {/* <Link to="/quote" className="cta-btn cta-btn-primary">
                Request a Quote
              </Link> */}
              <Link to={section?.content.action.target || '/contact'} className="cta-btn cta-btn-secondary">
                {section?.content.action.label ?? 'Contact Our Team'}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default CtaSection;
