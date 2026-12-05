import React from 'react';
import './ContactIntroSection.css';
import { CmsHeading, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ContactIntroSection = ({ 
  label = "Contact Us",
  title = "Let's discuss your project and how we can support",
  titleHighlight = "your MEP requirements.",
  description = "Have a project in planning or execution stage? Our engineering team is ready to assist you with reliable, compliant, and cost-effective MEP solutions. Get in touch with us today."
}) => {
  const section = useCmsSection('intro');
  if (section && !section.enabled) return null;
  return (
    <section className="contact-intro-section">
      <div className="contact-intro-container">
        <span className="contact-intro-label">{section?.content.eyebrow ?? label}</span>
        <h2 className="contact-intro-title">
          {section ? <CmsHeading heading={section.content.heading} /> : <>{title}<br /><span className="text-red">{titleHighlight}</span></>}
        </h2>
        <p className="contact-intro-description">{section?.content.body ?? description}</p>
      </div>
    </section>
  );
};

export default ContactIntroSection;
