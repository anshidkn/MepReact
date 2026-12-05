import React from 'react';
import FeatureIcon from '../../../FeatureIcon';
import './PartnersSection.css';
import { mediaUrl, useCms, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const PartnersSection = ({ logos }) => {
  const cms = useCms();
  const section = useCmsSection('partners');
  if (section && !section.enabled) return null;
  const repeats = section?.recordRefs.partnerDisplayIds.reduce((counts, id) => ({ ...counts, [id]: (counts[id] || 0) + 1 }), {}) || {};
  const partners = cms?.collections.partners || [];
  const rounds = Math.max(1, ...Object.values(repeats));
  const images = cms ? Array.from({ length: rounds }, (_, pass) => partners
    .filter((partner) => (repeats[partner.id] || 1) > pass).map((partner) => mediaUrl(partner.logo))).flat() : logos;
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
