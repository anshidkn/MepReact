import { optimizedImageUrl } from '../../../../shared/media/variants';
import React from 'react';
import './ProjectsDetailSections.css';
import { CmsHeading, mediaUrl, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ProjectDetailScope = ({ scopeItems = [], backgroundImage }) => {
  const section = useCmsSection('scope');
  if (section && !section.enabled) return null;
  return (
    <section
      className="project-detail-scope"
      style={section || backgroundImage ? { backgroundImage: `url(${optimizedImageUrl(section ? mediaUrl(section.media.background) : backgroundImage)})` } : {}}
    >
      <div className="project-detail-scope-container">
        <h2 className="scope-title">
          {section ? <CmsHeading heading={section.content.heading} emphasisClass="scope-title-highlight" /> : <>Scope of Work<span className="scope-title-highlight"> Breakdown</span></>}
        </h2>

        <div className="scope-grid">
          {scopeItems.map((item, index) => (
            <div key={index} className="scope-card">
              <h4 className="scope-card-title">{item.title}</h4>

              {Array.isArray(item.items) && item.items.length > 0 && (
                <ul className="scope-card-list">
                  {item.items.map((listItem, idx) => (
                    <li key={idx}>{listItem}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default ProjectDetailScope;
