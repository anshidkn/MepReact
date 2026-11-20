import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from 'react';
import { Link } from 'react-router-dom';
import './ProjectsFeaturedSection.css';

const ProjectsFeaturedSection = ({ 
  title = "Featured",
  titleHighlight = "Projects",
  projects = []
}) => {
  return (
    <section className="projects-featured-section">
      <div className="projects-featured-container">
        <h2 className="projects-featured-title">
          {title} <span className="text-red">{titleHighlight}</span>
        </h2>
        <div className="projects-featured-grid">
          {projects.map((project) => (
            <div key={project.id} className="project-card">
              <div className="project-card-image">
                <ResponsiveImage src={project.image} alt={project.title} />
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
