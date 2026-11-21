import { optimizedImageUrl } from '../../../../shared/media/variants';
import React from 'react';
import { Link } from 'react-router-dom';
import "../ProjectsHeroSection/ProjectsHeroSection.css";
import { CmsHeading, mediaUrl, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ProjectDetailHero = ({ backgroundImage }) => {
  const section = useCmsSection('hero');
  if (section && !section.enabled) return null;
  return (
    <section
      className="projects-hero"
      style={{ backgroundImage: `url(${optimizedImageUrl(section ? mediaUrl(section.media.background) : backgroundImage)})` }}
    >
      <div className="projects-hero-overlay" />
      <div className="projects-hero-content">
      <h1 className="projects-hero-title">{section ? <CmsHeading heading={section.content.heading} /> : 'OUR PROJECTS'}</h1>
      </div>
    </section>
  );
};
export default ProjectDetailHero;
