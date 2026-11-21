import { optimizedImageUrl } from '../../../../shared/media/variants';
import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from 'react';
import './ProjectsExperienceSection.css';
import { CmsHeading, mediaUrl, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ProjectsExperienceSection = ({ 
  titleRed = "Proven Experience",
  titleBlack = "You Can Rely On",
  description,
  image,
  backgroundImage
}) => {
  const section = useCmsSection('experience');
  if (section && !section.enabled) return null;
  return (
    <section 
      className="projects-experience-section"
      style={section || backgroundImage ? { backgroundImage: `url(${optimizedImageUrl(section ? mediaUrl(section.media.background) : backgroundImage)})` } : {}}
    >
      <div className="projects-experience-container">
        <div className="projects-experience-content">
          <h2 className="projects-experience-title">
            {section ? <CmsHeading heading={section.content.heading} /> : <><span className="text-red">{titleRed}</span><br />{titleBlack}</>}
          </h2>
          <p className="projects-experience-description">
            {section?.content.body ?? description}
          </p>
        </div>
        <div className="projects-experience-image">
          <ResponsiveImage src={section ? mediaUrl(section.media.primary) : image} alt={section?.media.primary.alt ?? 'Experienced professional at work'} />
        </div>
      </div>
    </section>
  );
};

export default ProjectsExperienceSection;
