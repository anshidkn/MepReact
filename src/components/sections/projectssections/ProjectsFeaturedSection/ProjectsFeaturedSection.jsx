import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from 'react';
import { Link } from 'react-router-dom';
import './ProjectsFeaturedSection.css';
import { CmsHeading, mediaUrl, useCms, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ProjectsFeaturedSection = ({ 
  title = "Featured",
  titleHighlight = "Projects",
  projects = []
}) => {
  const cms = useCms();
  const section = useCmsSection('featured');
  if (section && !section.enabled) return null;
  const cards = cms ? section.recordRefs.projectSlugs.map((slug) => cms.collections.projects.find((item) => item.slug === slug)).filter(Boolean).map((item) => ({ ...item, image: mediaUrl(item.cardImage), imageAlt: item.cardImage.alt, description: item.cardDescription })) : projects;
  return (
    <section className="projects-featured-section">
      <div className="projects-featured-container">
        <h2 className="projects-featured-title">
          {section ? <CmsHeading heading={section.content.heading} /> : <>{title} <span className="text-red">{titleHighlight}</span></>}
        </h2>
        <div className="projects-featured-grid">
          {cards.map((project) => (
            <div key={project.id} className="project-card">
              <div className="project-card-image">
                <ResponsiveImage src={project.image} alt={project.imageAlt || project.title} />
                <div className="project-image-tag">
                  {project.tag}
                </div>
              </div>
              <div className="project-card-content">
                <h3 className="project-card-title">{project.title}</h3>
                <p className="project-card-description">{project.description}</p>
                <Link className="project-card-btn" to={`/projects/${project.slug}`}>
                  View Details
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default ProjectsFeaturedSection;
