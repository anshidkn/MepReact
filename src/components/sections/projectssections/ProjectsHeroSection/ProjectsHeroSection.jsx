import { optimizedImageUrl } from '../../../../shared/media/variants';
import React from "react";
import "./ProjectsHeroSection.css";

const ProjectsHeroSection = ({ backgroundImage }) => {
  return (
    <section
      className="projects-hero"
      style={{ backgroundImage: `url(${optimizedImageUrl(backgroundImage)})` }}
    >
      <div className="projects-hero-overlay" />
      <div className="projects-hero-content">
      <h1 className="projects-hero-title">OUR PROJECTS</h1>
      </div>
    </section>
  );
};

export default ProjectsHeroSection;
