import React from 'react';
import FeatureIcon from '../../../FeatureIcon';
import './PartnersSection.css';
import { mediaUrl, referenced, useCms, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const PartnersSection = ({ logos }) => {
  const cms = useCms();
  const section = useCmsSection('partners');
  if (section && !section.enabled) return null;
  const images = cms ? referenced(cms.collections.partners, section.recordRefs.partnerDisplayIds).map((partner) => mediaUrl(partner.logo)) : logos;
  return (
    <section className="bg-white py-8 shadow-lg relative -mt-5">
      <div className="max-w-7xl mx-auto px-4">
        <div className="grid grid-cols-3 md:grid-cols-6 gap-4 md:gap-6 items-center justify-items-center">
          {images.map((logo, index) => (
            <FeatureIcon key={index} icon={logo} />
          ))}
        </div>
      </div>
    </section>
  );
};

export default PartnersSection;
