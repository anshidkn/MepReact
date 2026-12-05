import { backgroundMediaStyle } from '../../../../shared/media/backgroundMediaStyle';
import React from 'react';
import { Link } from 'react-router-dom';
import "../ProjectsHeroSection/ProjectsHeroSection.css";
import { CmsHeading, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ProjectDetailHero = ({ backgroundImage }) => {
  const section = useCmsSection('hero');
  if (section && !section.enabled) return null;
  return (
    <section
      className="projects-hero"
      style={backgroundMediaStyle(section ? section.media.background : backgroundImage)}
    >
      <div className="projects-hero-overlay" />
      <div className="projects-hero-content">
      <p className="projects-hero-title">{section ? <CmsHeading heading={section.content.heading} /> : 'OUR PROJECTS'}</p>
      </div>
    </section>
  );
};
export default ProjectDetailHero;
