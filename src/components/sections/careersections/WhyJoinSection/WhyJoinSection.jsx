import { optimizedImageUrl } from '../../../../shared/media/variants';
import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React from 'react';
import './WhyJoinSection.css';
import { CmsHeading, mediaUrl, ordered, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const CheckIcon = () => (
  <svg 
    width="18" 
    height="18" 
    viewBox="0 0 24 24" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg"
    className="why-join-check-icon"
  >
    <path 
      d="M5 13L9 17L19 7" 
      stroke="#10B981" 
      strokeWidth="3" 
      strokeLinecap="round" 
      strokeLinejoin="round"
    />
  </svg>
);

const WhyJoinSection = ({ 
  title = "Why Join Our",
  titleHighlight = "Team",
  description = "We believe that strong projects are built by strong teams. At AMEMCO, we provide opportunities to work on diverse projects while maintaining a culture of safety, professionalism, and continuous improvement.",
  benefits = [
    "Professional work environment",
    "Exposure to residential, commercial & industrial projects",
    "Focus on safety & quality standards",
    "Long-term career growth opportunities",
    "Supportive management & teamwork"
  ],
  image,
  backgroundImage
}) => {
  const section = useCmsSection('why_join');
  if (section && !section.enabled) return null;
  const items = section ? ordered(section.content.items).map((item) => item.text) : benefits;
  return (
    <section 
      className="why-join-section"
      style={section || backgroundImage ? { backgroundImage: `url(${optimizedImageUrl(section ? mediaUrl(section.media.background) : backgroundImage)})` } : {}}
    >
      <div className="why-join-container">
        <div className="why-join-content">
          <h2 className="why-join-title">
            {section ? <CmsHeading heading={{ segments: section.content.heading.segments.map((segment, index) => ({ ...segment, breakAfter: index === 0 })) }} /> : <>{title}<br /><span className="text-red">{titleHighlight}</span></>}
          </h2>
          <p className="why-join-description">{section?.content.body ?? description}</p>
          
          <ul className="why-join-benefits">
            {items.map((benefit, index) => (
              <li key={index} className="why-join-benefit-item">
                <CheckIcon />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="why-join-image">
          <ResponsiveImage src={section ? mediaUrl(section.media.primary) : image} alt={section?.media.primary.alt ?? 'Join our team'} />
        </div>
      </div>
    </section>
  );
};

export default WhyJoinSection;
