import React from 'react';
import { Link } from 'react-router-dom';
import amemcoLogo from '../../assets/variants/amemcogray-156.webp';
import faceBookIcon from '../../assets/facebook.svg';
import instagramIcon from '../../assets/instagram.svg';
import linkedinIcon from '../../assets/linkedin.svg';
import './Footer.css';
import { mediaUrl, ordered, useCms } from '../../features/publicCms/CmsRoute';



const Footer = () => {
  const cms = useCms();
  const site = cms?.site;
  const currentYear = new Date().getFullYear();

  const quickLinks = [
    { name: 'Home', path: '/' },
    { name: 'About Us', path: '/about' },
    { name: 'Services', path: '/services' },
    { name: 'Projects', path: '/projects' },
    { name: 'Careers', path: '/careers' },
    { name: 'Contact Us', path: '/contact' },
    { name: 'Request a Quote', path: null },
  ];

  const services = [
    { name: 'Electrical Engineering', path: '/services#electrical' },
    { name: 'HVAC / Mechanical', path: '/services#hvac' },
    { name: 'Plumbing & Drainage', path: '/services#plumbing' },
    { name: 'Fire Fighting Systems', path: '/services#fire' },
    { name: 'Low-Current Systems (ELV)', path: '/services#elv' },
    { name: 'BMS & Automation', path: '/services#bms' },
    { name: 'Annual Maintenance', path: '/services#maintenance' },
    { name: 'Testing & Commissioning', path: '/services#testing' },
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
                  {link.path && link.path !== '/quote' && !link.path.includes('#') ? <Link to={link.path}>{link.name}</Link> : <span title="Destination awaiting content-owner approval">{link.name}</span>}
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
                  <span title="Service destination awaiting content-owner approval">{service.name}</span>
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
              <span className="footer-contact-value">{site?.contact.phone ?? '+971 555135031'}</span>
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
                <a href={site ? `https://${site.contact.website}` : 'https://almasayamep.com'} target="_blank" rel="noopener noreferrer">
                  {site?.contact.website ?? 'almasayamep.com'}
                </a>
              </span>
            </div>

            <div className="footer-social">
              <h5>{site?.footer.socialHeading ?? 'Follow us on'}</h5>
              <div className="social-icons">
                {site ? ordered(site.social).filter((item) => item.enabled).map((item) => <a key={item.id} href={item.url} target="_blank" rel="noopener noreferrer"><img src={mediaUrl(item.icon)} alt={item.label} /></a>) : <>
                <a href="https://facebook.com" target="_blank" rel="noopener noreferrer">
                  <img src={faceBookIcon} alt="Facebook" />
                </a>
                <a href="https://instagram.com" target="_blank" rel="noopener noreferrer">
                  <img src={instagramIcon} alt="Instagram" />
                </a>
                <a href="https://linkedin.com" target="_blank" rel="noopener noreferrer">
                  <img src={linkedinIcon} alt="LinkedIn" />
                </a>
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
