import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from "react";
import { Link } from "react-router-dom";
import "./ServicesGridSection.css";
import { mediaUrl, useCms, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ServicesGridSection = ({ services }) => {
  const cms = useCms();
  const section = useCmsSection('grid');
  const serviceList = cms ? section.recordRefs.serviceSlugs.map((slug) => cms.collections.services.find((item) => item.slug === slug)).filter(Boolean).map((item) => ({ id: item.slug, title: item.cardTitle, description: item.cardDescription, image: mediaUrl(item.cardImage), imageAlt: item.cardImage.alt })) : services || [];
  if (section && !section.enabled) return null;

  return (
    <section className="services-grid-section">
      <div className="services-grid-container">
        <div className="services-grid">
          {!serviceList.length && <p>No services are available.</p>}
          {serviceList.map((service) =>
            service.image ? (
              <Link
                key={service.id}
                className="service-tile"
                to={`/services/${service.id}`}
              >
                <div className="service-tile-image">
                  <ResponsiveImage src={service.image} alt={service.imageAlt || service.title} />
                </div>

                <div className="service-tile-content">
                  <h3>{service.title}</h3>
                  <p>{service.description}</p>

                  <span className="service-tile-btn">
                    View Service
                  </span>
                </div>
              </Link>
            ) : null
          )}
        </div>
      </div>
    </section>
  );
};

export default ServicesGridSection;
