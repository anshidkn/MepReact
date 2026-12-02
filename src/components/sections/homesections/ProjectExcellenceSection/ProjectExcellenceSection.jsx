import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from 'react';
import { Link } from 'react-router-dom';
import './ProjectExcellenceSection.css';
import { CmsHeading, ordered, useCmsSection } from '../../../../features/publicCms/CmsRoute';
import { projectSlugs } from '../../../../features/projects/projectSlugs';

// The frozen cards retain their original broken targets. Only those three exact
// legacy values are mapped to the detail records already present in the site.
const legacyProjectTargets = {
  '/projects/luxury-villa-dubai': `/projects/${projectSlugs.luxuryVilla}`,
  '/projects/corporate-tower-abudhabi': `/projects/${projectSlugs.commercialOffice}`,
  '/projects/residential-building-abudhabi': `/projects/${projectSlugs.warehouse}`,
};
const projectTarget = (target) => legacyProjectTargets[target] || target;

// Arrow Icon Component
const ArrowIcon = () => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2.5" 
    strokeLinecap="round" 
    strokeLinejoin="round"
  >
    <path d="M5 12h14M12 5l7 7-7 7" />
  </svg>
);

const ProjectExcellenceSection = ({
  projectExcellenceImage1,
  projectExcellenceImage2,
  projectExcellenceImage3
}) => {
  const section = useCmsSection('project_excellence');
  const projects = [
    {
      image: projectExcellenceImage1,
      title: "Luxury Villa – Dubai",
      description: "Full MEP setup including HVAC, electrical distribution, plumbing, drainage & firefighting.",
      link: "/projects/luxury-villa-dubai"
    },
    {
      image: projectExcellenceImage2,
      title: "Corporate Office – Sharjah",
      description: "VRF installation,BMS integration,structured cabling & emergency systems.",
      link: "/projects/corporate-tower-abudhabi"
    },
    {
      image: projectExcellenceImage3,
      title: "Warehouse Complex – Jabel Ali",
      description: "Electrical containment,fire pump installation,sprinklers,ventilation and low-current systems.",
      link: "/projects/residential-building-abudhabi"
    }
  ];

  if (section && !section.enabled) return null;
  const cards = section ? ordered(section.content.cards).map((card) => ({ ...card, imageAlt: card.image.alt, image: card.image, link: card.target })) : projects;
  return (
    <section className="project-excellence-section">
      {/* Section Header */}
      <div className="project-excellence-header">
        <h2>
          {section ? <CmsHeading heading={section.content.heading} emphasisClass="text-[#B20E29]" /> : <>Our Project <span>Excellence</span></>}
        </h2>
        <p>
          {section?.content.body ?? 'Our track record speaks for itself. Every project is delivered with precision, safety, and complete authority compliance.'}
        </p>
      </div>

      {/* Featured Projects Watermark - Outside the slides */}
      <div className="featured-projects-watermark">
        Featured Projects
      </div>

      {/* Projects Container */}
      <div className="projects-container">
        {cards.map((project, index) => (
          <div className="project-slide" key={index}>
            {/* Background Image */}
            <ResponsiveImage
              src={project.image} 
              alt={project.imageAlt || project.title}
              className="project-slide-image"
            />
            
            {/* Dark Overlay */}
            <div className="project-slide-overlay"></div>
            
            {/* Project Info - appears on hover */}
            <div className="project-info">
              <h3 className="project-title">{project.title}</h3>
              <p className="project-description">{project.description}</p>
              {project.link && <Link to={projectTarget(project.link)} className="project-view-btn" aria-label={`View details for ${project.title}`}>View Details <ArrowIcon /></Link>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

export default ProjectExcellenceSection;
