import { optimizedImageUrl } from '../../../../shared/media/variants';
import { backgroundMediaStyle } from '../../../../shared/media/backgroundMediaStyle';
import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import redDiamond from "../../../../assets/red_diamond.png";
import "./ServicesHeroSection.css";
import { CmsHeading, mediaUrl, useCms, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const ServicesHeroSection = ({ backgroundImage, activeTab, showTabs = true }) => {
  const cms = useCms();
  const section = useCmsSection('hero');
  const navigate = useNavigate();
  const tabsRef = useRef(null);

  const tabs = [
    { id: "mechanical", label: "Mechanical (HVAC)" },
    { id: "electrical", label: "Electrical Engineering" },
    { id: "plumbing", label: "Plumbing & Drainage" },
    { id: "fire-fighting", label: "Fire Fighting & Fire Alarm" },
    { id: "low-current", label: "Low-Current (ELV)" },
    { id: "amc", label: "AMC & Facility Maintenance" },
  ];

  const visibleTabs = cms?.collections.services ? cms.collections.services.map((item) => ({ id: item.slug, label: item.cardTitle })) : tabs;
  useEffect(() => {
    const active = tabsRef.current?.querySelector('[aria-current="page"]');
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [activeTab]);
  const getTabClasses = (tabId, index) => {
    let classes = "services-tab";
    
    if (activeTab === tabId) {
      classes += " active";
      
      // Add position class for proper border-radius
      if (index === 0) {
        classes += " active-first";
      } else if (index === visibleTabs.length - 1) {
        classes += " active-last";
      } else {
        classes += " active-middle";
      }
    }
    
    return classes;
  };

  if (section && !section.enabled) return null;
  return (
    <section
      className="services-hero"
      style={backgroundMediaStyle(section ? section.media.background : backgroundImage)}
    >
      <div className="services-hero-overlay" />

      <div className="services-hero-content">
        <h1 className="services-hero-title">{section ? <CmsHeading heading={section.content.heading} /> : 'OUR SERVICES'}</h1>

        {(section?.content.showTabs ?? showTabs) && (
          <div className="services-tabs-wrapper">
            <div className="services-tabs" ref={tabsRef} role="group" aria-label="Service categories">
              {visibleTabs.map((tab, index) => (
                <button
                  type="button"
                  key={tab.id}
                  className={getTabClasses(tab.id, index)}
                  style={activeTab === tab.id ? { backgroundImage: `url(${optimizedImageUrl(section ? mediaUrl(section.media.decoration) : redDiamond)})` } : undefined}
                  onClick={() => navigate(`/services/${tab.id}`)}
                  aria-current={activeTab === tab.id ? 'page' : undefined}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default ServicesHeroSection;
