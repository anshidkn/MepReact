import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import amemcoWhiteLogo from "../../assets/variants/amemcowhite-156.webp";
import amemcoGrayLogo from "../../assets/variants/amemcogray-156.webp";
import CaretDown from "../../assets/CaretDown.png";
import './Navbar.css';

const Navbar = () => {
  const [isScrolled, setIsScrolled] = useState(false);
  const location = useLocation();
  const [mobileMenu, setMobileMenu] = useState({ path: '', open: false });
  const [mobileServices, setMobileServices] = useState({ path: '', open: false });
  const [desktopServicesOpen, setDesktopServicesOpen] = useState(false);
  const isMobileMenuOpen = mobileMenu.path === location.pathname && mobileMenu.open;
  const isMobileServicesOpen = mobileServices.path === location.pathname && mobileServices.open;

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const isActive = (path) => {
    if (path === '/') {
      return location.pathname === '/';
    }
    return location.pathname.startsWith(path);
  };

  const toggleMobileServices = () => setMobileServices({ path: location.pathname, open: !isMobileServicesOpen });

  return (
    <nav aria-label="Main navigation" className={`navbar fixed top-0 left-0 w-full z-50 ${isScrolled ? 'scrolled' : ''}`} onKeyDown={(event) => {
      if (event.key === 'Escape') {
        setDesktopServicesOpen(false);
        setMobileMenu({ path: location.pathname, open: false });
      }
    }}>
      <div className="container">
        <div className="navbar-content">
          {/* Logo */}
          <Link to="/" className="navbar-logo">
            <img
              src={isScrolled ? amemcoWhiteLogo : amemcoGrayLogo}
              alt="AMEMCO"
              className="navbar-logo-img"
            />
          </Link>

          {/* Desktop Navigation */}
          <ul className="navbar-nav">
            <li>
              <Link to="/" className={isActive('/') ? 'active' : ''}>Home</Link>
            </li>

            <li>
              <Link to="/about" className={isActive('/about') ? 'active' : ''}>About Us</Link>
            </li>

            {/* SERVICES DROPDOWN */}
            <li className={`navbar-dropdown ${desktopServicesOpen ? 'open' : ''}`} onMouseEnter={() => setDesktopServicesOpen(true)} onMouseLeave={() => setDesktopServicesOpen(false)} onFocus={() => setDesktopServicesOpen(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDesktopServicesOpen(false); }}>
              <button type="button" className={`dropdown-trigger ${isActive('/services') ? 'active' : ''}`} aria-expanded={desktopServicesOpen} aria-controls="desktop-services-menu" onClick={() => setDesktopServicesOpen((open) => !open)}>
                Services
                <img src={CaretDown} alt="" className="dropdown-caret" />
              </button>

              <div className="dropdown-menu-wrapper" id="desktop-services-menu">
                <ul className="dropdown-menu">
                  <li><Link to="/services" onClick={() => setDesktopServicesOpen(false)}>All Services</Link></li>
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
        <Link to="/" className={isActive('/') ? 'active' : ''}>
          Home
        </Link>

        <Link to="/about" className={isActive('/about') ? 'active' : ''}>
          About Us
        </Link>

        {/* SERVICES (mobile = collapsible accordion) */}
        <div className="mobile-services-group">
          <button 
            className={`mobile-services-title ${isActive('/services') ? 'active' : ''}`}
            onClick={toggleMobileServices}
            type="button"
            aria-expanded={isMobileServicesOpen}
            aria-controls="mobile-services-links"
          >
            Services
            <img 
              src={CaretDown} 
              alt="" 
              className={`mobile-caret ${isMobileServicesOpen ? 'open' : ''}`} 
            />
          </button>

          <div id="mobile-services-links" className={`mobile-services-links ${isMobileServicesOpen ? 'open' : ''}`}>
            <Link to="/services">All Services</Link>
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
      </div>
    </nav>
  );
};

export default Navbar;
