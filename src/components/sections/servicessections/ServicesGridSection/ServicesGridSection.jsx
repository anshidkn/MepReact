import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from "react";
import { Link } from "react-router-dom";
import "./ServicesGridSection.css";

const ServicesGridSection = ({ services }) => {
  const serviceList = services || [];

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
                  <ResponsiveImage src={service.image} alt={service.title} />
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
