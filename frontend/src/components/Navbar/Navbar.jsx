import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import amemcoWhiteLogo from "../../assets/variants/amemcowhite-156.webp";
import amemcoGrayLogo from "../../assets/variants/amemcogray-156.webp";
import CaretDown from "../../assets/CaretDown.png";
import './Navbar.css';
import { mediaUrl, ordered, useCms } from '../../features/publicCms/CmsRoute';

const Navbar = () => {
  const cms = useCms();
  const navigation = cms ? ordered(cms.site.navigation).filter((item) => item.enabled) : null;
  const [isScrolled, setIsScrolled] = useState(false);
  const location = useLocation();
  const [mobileMenu, setMobileMenu] = useState({ path: '', open: false });
  const [mobileServices, setMobileServices] = useState({ path: '', open: false });
  const [desktopServicesOpen, setDesktopServicesOpen] = useState(false);
  const [fitCompact, setFitCompact] = useState(false);
  const contentRef = useRef(null);
  const logoRef = useRef(null);
  const desktopRef = useRef(null);
  const servicesTriggerRef = useRef(null);
  const servicesMenuRef = useRef(null);
  const navigationLabels = navigation?.map((item) => item.label).join('|');
  const isMobileMenuOpen = mobileMenu.path === location.pathname && mobileMenu.open;
  const isMobileServicesOpen = mobileServices.path === location.pathname && mobileServices.open;

  useEffect(() => {
    const closeOutside = (event) => {
      if (!servicesMenuRef.current?.contains(event.target)) setDesktopServicesOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useLayoutEffect(() => {
    const content = contentRef.current;
    const logo = logoRef.current;
    const desktop = desktopRef.current;
    if (!content || !logo || !desktop) return undefined;
    const measure = () => {
      const needed = logo.getBoundingClientRect().width + desktop.scrollWidth + 32;
      setFitCompact(needed > content.clientWidth);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    observer.observe(logo);
    observer.observe(desktop);
    document.fonts.ready.then(measure);
    measure();
    return () => observer.disconnect();
  }, [navigationLabels]);

  const isActive = (path) => {
    if (path === '/') {
      return location.pathname === '/';
    }
    return Boolean(path) && location.pathname.startsWith(path);
  };

  const toggleMobileServices = () => setMobileServices({ path: location.pathname, open: !isMobileServicesOpen });

  return (
    <nav aria-label="Main navigation" className={`navbar fixed top-0 left-0 w-full z-50 ${isScrolled ? 'scrolled' : ''} ${fitCompact ? 'fit-compact' : ''}`} onKeyDown={(event) => {
      if (event.key === 'Escape') {
        if (desktopServicesOpen) servicesTriggerRef.current?.focus();
        setDesktopServicesOpen(false);
        setMobileMenu({ path: location.pathname, open: false });
      }
    }}>
      <div className="container">
        <div className="navbar-content" ref={contentRef}>
          {/* Logo */}
          <Link to="/" className="navbar-logo" ref={logoRef}>
            <img
              src={cms ? mediaUrl(isScrolled ? cms.site.brand.logoLight : cms.site.brand.logoDark) : isScrolled ? amemcoWhiteLogo : amemcoGrayLogo}
              alt={cms?.site.brand.displayName ?? 'AL MASAYA'}
              className="navbar-logo-img"
            />
          </Link>

          {/* Desktop Navigation */}
          <ul className="navbar-nav" ref={desktopRef} aria-hidden={fitCompact} inert={fitCompact}>
            {navigation ? navigation.map((item) => item.children?.some((child) => child.enabled) ? (
              <li key={item.id} ref={servicesMenuRef} className={`navbar-dropdown ${desktopServicesOpen ? 'open' : ''}`} onMouseEnter={() => setDesktopServicesOpen(true)} onMouseLeave={() => setDesktopServicesOpen(false)} onFocus={() => setDesktopServicesOpen(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDesktopServicesOpen(false); }}>
                <div className="desktop-services-control"><Link to={item.path || '/services'} className={`dropdown-trigger ${isActive(item.path) ? 'active' : ''}`} onClick={() => setDesktopServicesOpen(false)}>{item.label}</Link><button ref={servicesTriggerRef} type="button" className="services-menu-toggle" aria-label={`Toggle ${item.label} submenu`} aria-expanded={desktopServicesOpen} aria-controls="desktop-services-menu" onClick={() => setDesktopServicesOpen((open) => !open)}><img src={CaretDown} alt="" className="dropdown-caret" /></button></div>
                <div className="dropdown-menu-wrapper" id="desktop-services-menu"><ul className="dropdown-menu">
                  {ordered(item.children).filter((child) => child.enabled).map((child) => <li key={child.id}>{child.path ? <Link to={child.path} onClick={() => setDesktopServicesOpen(false)}>{child.label}</Link> : <span>{child.label}</span>}</li>)}
                </ul></div>
              </li>
            ) : <li key={item.id}>{item.path ? <Link to={item.path} className={isActive(item.path) ? 'active' : ''}>{item.label}</Link> : <span>{item.label}</span>}</li>) : <>
            <li>
              <Link to="/" className={isActive('/') ? 'active' : ''}>Home</Link>
            </li>

            <li>
              <Link to="/about" className={isActive('/about') ? 'active' : ''}>About Us</Link>
            </li>

            {/* SERVICES DROPDOWN */}
            <li ref={servicesMenuRef} className={`navbar-dropdown ${desktopServicesOpen ? 'open' : ''}`} onMouseEnter={() => setDesktopServicesOpen(true)} onMouseLeave={() => setDesktopServicesOpen(false)} onFocus={() => setDesktopServicesOpen(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDesktopServicesOpen(false); }}>
              <div className="desktop-services-control"><Link to="/services" className={`dropdown-trigger ${isActive('/services') ? 'active' : ''}`} onClick={() => setDesktopServicesOpen(false)}>Services</Link><button ref={servicesTriggerRef} type="button" className="services-menu-toggle" aria-label="Toggle Services submenu" aria-expanded={desktopServicesOpen} aria-controls="desktop-services-menu" onClick={() => setDesktopServicesOpen((open) => !open)}><img src={CaretDown} alt="" className="dropdown-caret" /></button></div>

              <div className="dropdown-menu-wrapper" id="desktop-services-menu">
                <ul className="dropdown-menu">
                  <li><Link to="/services/mechanical">Mechanical (HVAC)</Link></li>
                  <li><Link to="/services/electrical">Electrical Engineering</Link></li>
                  <li><Link to="/services/plumbing">Plumbing & Drainage</Link></li>
                  <li><Link to="/services/fire-fighting">Fire Fighting & Fire Alarm</Link></li>
                  <li><Link to="/services/low-current">Low-Current (ELV)</Link></li>
                  <li><Link to="/services/amc">AMC & Facility Maintenance</Link></li>
                </ul>
              </div>
            </li>

            <li>
              <Link to="/projects" className={isActive('/projects') ? 'active' : ''}>Projects</Link>
            </li>
            
            <li>
              <Link to="/careers" className={isActive('/careers') ? 'active' : ''}>Careers</Link>
            </li>

            <li>
              <Link to="/contact" className={isActive('/contact') ? 'active' : ''}>Contact Us</Link>
            </li>
            </>}
          </ul>

          {/* Mobile Menu Toggle */}
          <button
            className={`navbar-mobile-toggle ${isMobileMenuOpen ? 'active' : ''}`}
            type="button"
            onClick={() => setMobileMenu({ path: location.pathname, open: !isMobileMenuOpen })}
            aria-label={isMobileMenuOpen ? 'Close mobile menu' : 'Open mobile menu'}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-navigation"
          >
            <span></span>
            <span></span>
            <span></span>
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      <div id="mobile-navigation" className={`navbar-mobile-menu ${isMobileMenuOpen ? 'active' : ''}`}>
        {navigation ? navigation.map((item) => item.children?.some((child) => child.enabled) ? <div key={item.id} className="mobile-services-group">
          <div className="mobile-services-heading"><Link to={item.path || '/services'} className={`mobile-services-title ${isActive(item.path) ? 'active' : ''}`}>{item.label}</Link><button className="mobile-services-toggle" onClick={toggleMobileServices} type="button" aria-label={`Toggle ${item.label} categories`} aria-expanded={isMobileServicesOpen} aria-controls="mobile-services-links"><img src={CaretDown} alt="" className={`mobile-caret ${isMobileServicesOpen ? 'open' : ''}`} /></button></div>
          <div id="mobile-services-links" className={`mobile-services-links ${isMobileServicesOpen ? 'open' : ''}`}>
            {ordered(item.children).filter((child) => child.enabled).map((child) => child.path ? <Link key={child.id} to={child.path}>{child.label}</Link> : <span key={child.id}>{child.label}</span>)}
          </div>
        </div> : item.path ? <Link key={item.id} to={item.path} className={isActive(item.path) ? 'active' : ''}>{item.label}</Link> : <span key={item.id}>{item.label}</span>) : <>
        <Link to="/" className={isActive('/') ? 'active' : ''}>
          Home
        </Link>

        <Link to="/about" className={isActive('/about') ? 'active' : ''}>
          About Us
        </Link>

        {/* SERVICES (mobile = collapsible accordion) */}
        <div className="mobile-services-group">
          <div className="mobile-services-heading"><Link to="/services" className={`mobile-services-title ${isActive('/services') ? 'active' : ''}`}>
            Services
          </Link><button
            className="mobile-services-toggle"
            onClick={toggleMobileServices}
            type="button"
            aria-label="Toggle Services categories"
            aria-expanded={isMobileServicesOpen}
            aria-controls="mobile-services-links"
          >
            <img 
              src={CaretDown} 
              alt="" 
              className={`mobile-caret ${isMobileServicesOpen ? 'open' : ''}`} 
            />
          </button></div>

          <div id="mobile-services-links" className={`mobile-services-links ${isMobileServicesOpen ? 'open' : ''}`}>
            <Link to="/services/mechanical">Mechanical (HVAC)</Link>
            <Link to="/services/electrical">Electrical Engineering</Link>
            <Link to="/services/plumbing">Plumbing & Drainage</Link>
            <Link to="/services/fire-fighting">Fire Fighting & Fire Alarm</Link>
            <Link to="/services/low-current">Low-Current (ELV)</Link>
            <Link to="/services/amc">AMC & Facility Maintenance</Link>
          </div>
        </div>

        <Link to="/projects" className={isActive('/projects') ? 'active' : ''}>
          Projects
        </Link>

        <Link to="/careers" className={isActive('/careers') ? 'active' : ''}>
          Careers
        </Link>
        <Link to="/contact" className={isActive('/contact') ? 'active' : ''}>
          Contact Us
        </Link>
        </>}
      </div>
    </nav>
  );
};

export default Navbar;
