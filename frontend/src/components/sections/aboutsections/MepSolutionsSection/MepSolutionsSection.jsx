import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import { backgroundMediaStyle } from '../../../../shared/media/backgroundMediaStyle';
import React from "react";
import "./MepSolutionsSection.css";
import { CmsHeading, ordered, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const MepSolutionsSection = ({ services }) => {
  const section = useCmsSection('mep_solutions');
  if (section && !section.enabled) return null;
  const cards = section ? ordered(section.content.cards).map((card) => ({ ...card, icon: card.icon })) : services;
  return (
    <section className="mep-solutions-section">
      <div className="mep-solutions-container">
        <div className="mep-solutions-header">
          <span className="mep-solutions-label">{section?.content.eyebrow ?? 'What We Do'}</span>
          <h2 className="mep-solutions-title">
            {section ? <CmsHeading heading={section.content.heading} segmentClasses={{ 0: 'text-red', 1: null }} /> : <><span className="text-red">Complete MEP Solutions</span><br />Under One Roof</>}
          </h2>
        </div>

        <div className="mep-solutions-grid">
          {cards.map((service, index) => (
            <div
              key={index}
              className="mep-solution-pill"
              style={section ? backgroundMediaStyle(section.media.background) : undefined}
            >
              <div className="mep-solution-avatar">
                <ResponsiveImage src={service.icon} alt={service.title} />
              </div>

              <div className="mep-solution-text">
                <span className="mep-solution-title">
                  {service.title}
                </span>
                {service.subtitle && (
                  <span className="mep-solution-subtitle">
                    {service.subtitle}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default MepSolutionsSection;
