import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from 'react';
import './ProjectsIntroSection.css';
import { CmsHeading, mediaUrl, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ProjectsIntroSection = ({ 
  label = "Projects",
  title,
  titleHighlight,
  description,
  image1
}) => {
  const section = useCmsSection('intro');
  if (section && !section.enabled) return null;
  return (
    <section className="projects-intro-section">
      <div className="projects-intro-container">
        <span className="projects-intro-label">{section?.content.eyebrow ?? label}</span>
        <h2 className="projects-intro-title">
          {section ? <CmsHeading heading={{ segments: section.content.heading.segments.map((segment, index) => ({ ...segment, breakAfter: index === 0 })) }} segmentClasses={{ 2: '' }} /> : <>{title}<br /><span className="text-red">{titleHighlight} </span><span>across UAE.</span></>}
        </h2>
        <p className="projects-intro-description">
          {section?.content.body ?? description}
        </p>
        <div className="projects-intro-images">
          <div className="projects-intro-image projects-intro-image">
            <ResponsiveImage src={section ? mediaUrl(section.media.primary) : image1} alt={section?.media.primary.alt ?? 'Project showcase 1'} />
          </div>
        </div>
      </div>
    </section>
  );
};

export default ProjectsIntroSection;
