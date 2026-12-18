import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import favicon from '../../assets/variants/amemcogray-156.webp';
import { mediaUrl, useCms } from '../../features/publicCms/CmsRoute';
import { companyName } from '../company';

const titles = {
  '/': 'Home', '/about': 'About Us', '/services': 'Services',
  '/projects': 'Projects', '/careers': 'Careers', '/contact': 'Contact Us',
};

export default function RouteMetadata() {
  const location = useLocation();
  const cms = useCms();
  useEffect(() => {
    const routeTitle = cms?.data.title || titles[location.pathname] ||
      (location.pathname.startsWith('/services/') ? 'Service Details' :
        location.pathname.startsWith('/projects/') ? 'Project Details' : 'Page Not Found');
    document.title = `${routeTitle} | ${cms?.site.brand.displayName ?? companyName}`;
    let description = document.querySelector('meta[name="description"]');
    if (!description) {
      description = document.createElement('meta');
      description.name = 'description';
      document.head.appendChild(description);
    }
    description.content = cms?.data.metaDescription || cms?.data.description || `${cms?.site.brand.displayName ?? companyName} delivers MEP engineering services in the UAE.`;
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = new URL(window.location.pathname, window.location.origin).href;
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) {
      icon.href = cms ? mediaUrl(cms.site.brand.logoDark) : favicon;
      if (cms) icon.removeAttribute('type');
      else icon.type = 'image/webp';
    }
  }, [location.pathname, cms]);
  return null;
}
