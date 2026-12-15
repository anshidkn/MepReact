import React from 'react';
import { Link } from 'react-router-dom';
import amemcoLogo from '../../assets/variants/amemcogray-156.webp';
import faceBookIcon from '../../assets/facebook.svg';
import instagramIcon from '../../assets/instagram.svg';
import linkedinIcon from '../../assets/linkedin.svg';
import './Footer.css';
import { mediaUrl, ordered, useCms } from '../../features/publicCms/CmsRoute';
import { serviceSlugs } from '../../features/services/serviceSlugs';
import { projectSlugs } from '../../features/projects/projectSlugs';
import { safeExternalUrl, safeWebsiteUrl } from '../../shared/links/safeDestinations';

const supportedPaths = new Set(['/', '/about', '/services', '/projects', '/careers', '/contact',
  ...Object.values(serviceSlugs).map((slug) => `/services/${slug}`),
  ...Object.values(projectSlugs).map((slug) => `/projects/${slug}`)]);
function FooterDestination({ path, children, title = 'Destination awaiting content-owner approval' }) {
  if (supportedPaths.has(path)) return <Link to={path}>{children}</Link>;
  const external = safeExternalUrl(path);
  return external ? <a href={external} target="_blank" rel="noopener noreferrer">{children}</a> : <span title={title}>{children}</span>;
}
const socialDestination = (raw) => {
  try {
    const safe = safeExternalUrl(raw);
    if (!safe) return false;
    const url = new URL(safe);
    const host = url.hostname.replace(/^www\./, '');
    return !(new Set(['facebook.com', 'instagram.com', 'linkedin.com']).has(host) && url.pathname === '/');
  } catch { return false; }
};


const Footer = () => {
  const cms = useCms();
  const site = cms?.site;
  const currentYear = new Date().getFullYear();

  // Owner-approved footer configuration: no quote link; the six canonical
  // service routes; BMS & Automation and Testing & Commissioning keep their
  // approved names without an invented destination.
  const quickLinks = [
    { name: 'Home', path: '/' },
    { name: 'About Us', path: '/about' },
    { name: 'Services', path: '/services' },
    { name: 'Projects', path: '/projects' },
    { name: 'Careers', path: '/careers' },
    { name: 'Contact Us', path: '/contact' },
  ];

  const services = [
    { name: 'Electrical Engineering', path: '/services/electrical' },
    { name: 'HVAC / Mechanical', path: '/services/mechanical' },
    { name: 'Plumbing & Drainage', path: '/services/plumbing' },
    { name: 'Fire Fighting Systems', path: '/services/fire-fighting' },
    { name: 'Low-Current Systems (ELV)', path: '/services/low-current' },
    { name: 'BMS & Automation', path: null },
    { name: 'Annual Maintenance', path: '/services/amc' },
    { name: 'Testing & Commissioning', path: null },
  ];

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-content">
          {/* Company Info */}
          <div className="footer-company">
            <div className="footer-logo">
              <div className="footer-logo-icon">
                <img
                  src={site ? mediaUrl(site.brand.logoDark) : amemcoLogo}
                  alt={site?.brand.displayName ?? 'AMEMCO Logo'}
                  className="footer-logo-image"
                />
              </div>
              <div className="footer-logo-text">
                <p>{site ? site.footer.displayNameLines.map((line, index) => <React.Fragment key={index}>{index > 0 && <br />}{line}</React.Fragment>) : <>Al Masaya Electro<br />Mechanical Company</>}</p>
              </div>
            </div>
            <p>
              {site?.footer.description ?? 'Delivering high-quality MEP engineering solutions with a focus on safety, efficiency, and long-term performance.'}
            </p>
          </div>

          {/* Quick Links */}
          <div className="footer-column">
            <h4>{site?.footer.quickLinksHeading ?? 'Quick Links'}</h4>
            <ul className="footer-links">
              {(site ? ordered(site.footer.quickLinks).filter((link) => link.enabled).map((link) => ({ name: link.label, path: link.path })) : quickLinks).map((link, index) => (
                <li key={index}>
                  <FooterDestination path={link.path}>{link.name}</FooterDestination>
                </li>
              ))}
            </ul>
          </div>

          {/* Our Services */}
          <div className="footer-column">
            <h4>{site?.footer.serviceLinksHeading ?? 'Our Services'}</h4>
            <ul className="footer-links">
              {(site ? ordered(site.footer.serviceLinks).filter((link) => link.enabled).map((link) => ({ name: link.label, path: link.path })) : services).map((service, index) => (
                <li key={index}>
                  <FooterDestination path={service.path} title="Service destination awaiting content-owner approval">{service.name}</FooterDestination>
                </li>
              ))}
            </ul>
          </div>

          {/* Company Info & Social */}
          <div className="footer-column">
            <h4>{site?.footer.companyHeading ?? 'Company'}</h4>
            <div className="footer-contact-item">
              <span className="footer-contact-label">Address:</span>
              <span className="footer-contact-value">{site?.contact.address ?? 'Abu Hail, Dubai, UAE'}</span>
            </div>
            <div className="footer-contact-item">
              <span className="footer-contact-label">Phone:</span>
              <span className="footer-contact-value"><a href={`tel:${site?.contact.phone ?? '+971 555135031'}`}>{site?.contact.phone ?? '+971 555135031'}</a></span>
            </div>
            <div className="footer-contact-item">
              <span className="footer-contact-label">Email:</span>
              <span className="footer-contact-value">
                <a href={`mailto:${site?.contact.email ?? 'info@almasayamep.com'}`}>{site?.contact.email ?? 'info@almasayamep.com'}</a>
              </span>
            </div>
            <div className="footer-contact-item">
              <span className="footer-contact-label">Website:</span>
              <span className="footer-contact-value">
                {safeWebsiteUrl(site?.contact.website ?? 'almasayamep.com')
                  ? <a href={safeWebsiteUrl(site?.contact.website ?? 'almasayamep.com')} target="_blank" rel="noopener noreferrer">{site?.contact.website ?? 'almasayamep.com'}</a>
                  : <span title="Website destination is unavailable">{site?.contact.website ?? 'almasayamep.com'}</span>}
              </span>
            </div>

            <div className="footer-social">
              <h5>{site?.footer.socialHeading ?? 'Follow us on'}</h5>
              <div className="social-icons">
                {site ? ordered(site.social).filter((item) => item.enabled).map((item) => socialDestination(item.url)
                  ? <a key={item.id} href={item.url} target="_blank" rel="noopener noreferrer"><img src={mediaUrl(item.icon)} alt={item.label} /></a>
                  : <span key={item.id} title="Company social destination awaiting confirmation"><img src={mediaUrl(item.icon)} alt={item.label} /></span>) : <>
                <span title="Company Facebook destination awaiting confirmation"><img src={faceBookIcon} alt="Facebook" /></span>
                <span title="Company Instagram destination awaiting confirmation"><img src={instagramIcon} alt="Instagram" /></span>
                <span title="Company LinkedIn destination awaiting confirmation"><img src={linkedinIcon} alt="LinkedIn" /></span>
                </>}
              </div>
            </div>

          </div>
        </div>

        <div className="footer-bottom">
          <p>{site ? site.footer.copyrightTemplate.replaceAll('{year}', String(currentYear)) : <>© {currentYear} AMEMCO – Al Masaya Electro Mechanical Company. All rights reserved.</>}</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
