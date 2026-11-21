import { optimizedImageUrl } from '../../../../shared/media/variants';
import React from 'react';
import './ProjectsnumbersTrustSection.css';
import { CmsHeading, mediaUrl, ordered, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const NumbersTrustSection = ({ backgroundImage }) => {
  const section = useCmsSection('numbers_trust');
  const stats = [
    { number: '10+', label1: 'Years of Industry', label2: 'Experience' },
    { number: '50+', label1: 'Projects Successfully', label2: 'Delivered' },
    { number: '30+', label1: 'Skilled', label2: 'Professionals' },
    { number: '100%', label1: 'Compliance with', label2: 'UAE Standards' },
  ];

  if (section && !section.enabled) return null;
  const items = section ? ordered(section.content.stats).map((stat) => ({ ...stat, label1: stat.labelLines[0], label2: stat.labelLines[1] })) : stats;
  return (
    <section className="numbers-trust-section">
      <div className="numbers-trust-container">
        <div className="numbers-trust-header">
          <h2 className="numbers-trust-title">
            {section ? <CmsHeading heading={section.content.heading} segmentClasses={{ 1: 'text-red' }} /> : <>Numbers That Build<br /><span className="text-red">Trust</span></>}
          </h2>
        </div>

        <div className="numbers-trust-stats"
        style={section || backgroundImage ? { backgroundImage: `url(${optimizedImageUrl(section ? mediaUrl(section.media.background) : backgroundImage)})` } : {}}
        >
          {items.map((stat, index) => (
            <div key={index} className="numbers-trust-stat">
              <span className="stat-number">{stat.number}</span>
              <div className="stat-label">
                <span>{stat.label1}</span>
                <span>{stat.label2}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default NumbersTrustSection;
