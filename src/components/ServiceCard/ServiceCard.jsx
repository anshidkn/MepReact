import ResponsiveImage from '../../shared/media/ResponsiveImage';
import React from 'react';

const ServiceCard = ({ title, subtitle, description, image, imageAlt }) => (
  <div className="service-card">
    <div className="service-card-top">
      <div className="service-card-img">
        <ResponsiveImage src={image} alt={imageAlt || title} />
      </div>

      <h3 className="service-card-title">
        {title}
        <span className="service-card-subtitle">{subtitle}</span>
      </h3>
    </div>

    <p className="service-card-desc">{description}</p>
  </div>
);

export default ServiceCard;
