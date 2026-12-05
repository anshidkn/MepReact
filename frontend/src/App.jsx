import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';

import './App.css';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import BackToTop from './components/BackToTop';
import Home from './pages/Home';
import AboutUs from './pages/AboutUs';
import Services from './pages/Services';
import ServiceDetail from './pages/ServiceDetail';
import Projects from './pages/Projects';
import ProjectDetails from './pages/ProjectDetail';
import Careers from './pages/Careers';
import ContactUs from './pages/ContactUs';
import NotFound from './pages/NotFound';
import RouteMetadata from './shared/layout/RouteMetadata';
import PublicScrollManager from './shared/layout/PublicScrollManager';
import { CmsRoute } from './features/publicCms/CmsRoute';
import { publicCmsEnabled } from './shared/api/publicConfig';

const publicRouteBase = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

function PublicShell({ pending, navigation, placeholder, warning }) {
  return <div className="app">
    <PublicScrollManager pending={pending} />
    {!pending && <RouteMetadata />}
    <a className="skip-link" href="#main-content">Skip to content</a>
    {navigation || <Navbar />}
    <main id="main-content" className="main-content" tabIndex="-1">
      {warning}
      {pending ? placeholder : <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<AboutUs />} />
        <Route path="/services" element={<Services />} />
        <Route path="/services/:serviceId" element={<ServiceDetail />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/projects/:projectId" element={<ProjectDetails />} />
        <Route path="/careers" element={<Careers />} />
        <Route path="/contact" element={<ContactUs />} />
        <Route path="*" element={<NotFound />} />
      </Routes>}
    </main>
    {!pending && <Footer />}
    <BackToTop />
  </div>;
}

export default function App() {
  return <Router basename={publicRouteBase}>
    {publicCmsEnabled ? <CmsRoute>{(props) => <PublicShell {...props} />}</CmsRoute> : <PublicShell />}
  </Router>;
}
