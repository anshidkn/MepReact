/* eslint-disable react-refresh/only-export-components -- shared hooks and presentation helpers use one release context */
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import brandLogo from '../../assets/al-masaya/logo-dark-surface.webp';
import '../../components/sections/servicessections/ServicesHeroSection/ServicesHeroSection.css';
import './loading.css';
import { Link, useLocation } from 'react-router-dom';
import { loadHostedPublishedRoute, loadPublishedRoute, publishedGet, PublishedApiError } from '../../shared/api/published';
import { hostedPublicCms } from '../../shared/api/publicConfig';

const CmsContext = createContext(null);

export function useCms() {
  return useContext(CmsContext);
}

export function useCmsSection(key) {
  const cms = useCms();
  return cms?.sections?.find((section) => section.key === key) || null;
}

export function CmsHeading({ heading, emphasisClass = 'text-red', segmentClasses = {} }) {
  return heading?.segments?.map((segment, index) => (
    <React.Fragment key={index}>
      {index > 0 && !heading.segments[index - 1].breakAfter && /[\p{L}\p{N}]$/u.test(heading.segments[index - 1].text) && /^[\p{L}\p{N}]/u.test(segment.text) ? ' ' : null}
      {Object.hasOwn(segmentClasses, index) ? (segmentClasses[index] === null ? segment.text : <span className={segmentClasses[index]}>{segment.text}</span>) : segment.emphasis ? <span className={emphasisClass}>{segment.text}</span> : segment.text}
      {segment.breakAfter && <br />}
    </React.Fragment>
  ));
}

export const mediaUrl = (media) => media?.url || null;
export const ordered = (items = []) => [...items].sort((a, b) => a.order - b.order);
export const referenced = (items = [], ids = []) => ids.map((id) => items.find((item) => item.id === id)).filter(Boolean);
export const fieldCopy = (copy, name, property, fallback) => copy?.fields?.[name]?.[property] ?? fallback;
export function FieldHelp({ copy, name }) {
  return copy?.fields?.[name]?.helpText ? <small>{copy.fields[name].helpText}</small> : null;
}

const sectionKeys = {
  home: ['hero', 'partners', 'trusted_mep', 'why_choose_us', 'core_services', 'industries', 'project_excellence', 'testimonials', 'cta'],
  about: ['hero', 'intro', 'trusted_partner', 'mep_solutions', 'mission_vision_values', 'numbers_trust', 'safety_quality', 'cta'],
  services: ['hero', 'intro', 'grid', 'cta'],
  projects: ['hero', 'intro', 'experience', 'featured', 'numbers_trust', 'cta'],
  careers: ['hero', 'intro', 'why_join', 'submit_resume'],
  contact: ['hero', 'intro', 'here_to_help', 'send_message'],
  service: ['hero', 'detail', 'cta'],
  project: ['hero', 'content', 'scope', 'highlights', 'gallery', 'cta'],
};

const contentFields = {
  home: { hero: 'heading body action', trusted_mep: 'heading body', why_choose_us: 'heading items', core_services: 'heading body cards action', industries: 'heading body', project_excellence: 'heading body cards', testimonials: 'heading', cta: 'heading body action' },
  about: { hero: 'heading', intro: 'eyebrow heading body', trusted_partner: 'eyebrow heading paragraphs', mep_solutions: 'eyebrow heading cards', mission_vision_values: 'mission vision valuesHeading values', numbers_trust: 'heading stats', safety_quality: 'heading body', cta: 'heading body action' },
  services: { hero: 'heading showTabs', intro: 'eyebrow heading body', cta: 'heading body action' },
  projects: { hero: 'heading', intro: 'eyebrow heading body', experience: 'heading body', featured: 'heading', numbers_trust: 'heading stats', cta: 'heading body action' },
  careers: { hero: 'heading', intro: 'eyebrow heading body', why_join: 'heading body items', submit_resume: 'heading formCopy' },
  contact: { hero: 'heading', intro: 'eyebrow heading body', here_to_help: 'heading body contact map', send_message: 'heading body formCopy' },
  service: { hero: 'heading showTabs', detail: 'breadcrumbLabel offersLabel offersHeading', cta: 'heading body action' },
  project: { hero: 'heading', content: 'breadcrumbLabel fixedHeading', scope: 'heading', highlights: 'heading', gallery: 'heading', cta: 'heading body action' },
};

const mediaFields = {
  home: { trusted_mep: 'primary decorative', why_choose_us: 'primary secondary', industries: 'background', cta: 'background illustration' },
  about: { hero: 'background', intro: 'primary', trusted_partner: 'primary background', mep_solutions: 'background', mission_vision_values: 'mission vision background', numbers_trust: 'background', safety_quality: 'primary', cta: 'background illustration' },
  services: { hero: 'background decoration', cta: 'background illustration' },
  projects: { hero: 'background', intro: 'primary', experience: 'primary background', numbers_trust: 'background', cta: 'background illustration' },
  careers: { hero: 'background', why_join: 'primary background', submit_resume: 'primary background' },
  contact: { hero: 'background', here_to_help: 'background', send_message: 'primary' },
  service: { hero: 'background decoration', detail: 'background', cta: 'background illustration' },
  project: { hero: 'background', scope: 'background', gallery: 'background', cta: 'background illustration' },
};

const fields = (shape, names = '') => names.split(' ').filter(Boolean).every((name) => Object.hasOwn(shape || {}, name) && shape[name] !== null);
const mediaReady = (media) => Boolean(media && typeof media.url === 'string' && media.url);

export function validatePublishedRoute(route) {
  const sections = route.data?.sections;
  const template = route.type === 'page' ? route.data.key : route.type;
  const expected = sectionKeys[template];
  const site = route.site;
  const sectionsComplete = expected && Array.isArray(sections) && expected.every((key) => {
    const section = sections.find((item) => item.key === key);
    return section && section.content && section.media && section.recordRefs
      && typeof section.enabled === 'boolean'
      && fields(section.content, contentFields[template][key])
      && (mediaFields[template][key] || '').split(' ').filter(Boolean).every((slot) => mediaReady(section.media[slot]));
  });
  const siteComplete = mediaReady(site?.brand?.logoLight) && mediaReady(site?.brand?.logoDark)
    && fields(site?.brand, 'displayName') && Array.isArray(site?.navigation)
    && Array.isArray(site?.social) && fields(site?.contact, 'address phone email website')
    && Array.isArray(site?.footer?.quickLinks) && Array.isArray(site?.footer?.serviceLinks)
    && Array.isArray(site?.footer?.displayNameLines)
    && fields(site?.footer, 'description quickLinksHeading serviceLinksHeading companyHeading socialHeading copyrightTemplate');
  if (!sectionsComplete || !siteComplete) {
    throw new PublishedApiError('The published release is incomplete.', 503, 'invalid_publication');
  }
  for (const key of ['send_message', 'submit_resume']) {
    const section = sections.find((item) => item.key === key);
    const copy = section?.content.formCopy;
    const names = key === 'send_message' ? 'firstName lastName email phone company message' : 'firstName lastName email phone expertise experience resume message';
    const completeFields = names.split(' ').every((name) => copy?.fields?.[name] && ['label', 'placeholder', 'helpText'].every((property) => Object.hasOwn(copy.fields[name], property)));
    if (section && (!completeFields || !copy.submitButtonLabel || (key === 'submit_resume' && (!copy.browseButtonLabel || !copy.selectedFileLabel)))) {
      throw new PublishedApiError('The published form copy is incomplete.', 503, 'invalid_publication');
    }
  }
  if (route.data.key === 'home') {
    if (!route.collections['hero-slides']?.length || route.collections['hero-slides'].some((slide) => !mediaReady(slide.image))) {
      throw new PublishedApiError('The published hero slides are incomplete.', 503, 'invalid_publication');
    }
  }
  if (route.type === 'service') {
    if (!route.collections.services?.some((item) => item.slug === route.data.slug)) throw new PublishedApiError('Service publication is not listed.', 503, 'invalid_publication');
    if (sections.find((section) => section.key === 'detail').recordRefs.serviceSlug !== route.data.slug) throw new PublishedApiError('Service publication does not match this route.', 503, 'invalid_publication');
  }
  if (route.type === 'project') {
    if (['content', 'scope', 'highlights', 'gallery'].some((key) => sections.find((section) => section.key === key).recordRefs.projectSlug !== route.data.slug)) throw new PublishedApiError('Project publication does not match this route.', 503, 'invalid_publication');
  }
  return route;
}

function PendingNavigation() {
  return <nav className="cms-pending-nav" aria-label="Main navigation">
    <Link to="/" aria-label="AL MASAYA home"><img className="navbar-logo-img" src={brandLogo} alt="" width="156" height="92" /></Link>
    <details onKeyDown={(event) => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary').focus();
      }
    }}><summary>Navigate</summary><div>
      {['about', 'services', 'projects', 'careers', 'contact'].map((path) => <Link key={path} to={`/${path}`}>{path[0].toUpperCase() + path.slice(1)}</Link>)}
    </div></details>
  </nav>;
}

function RouteSkeleton({ pathname }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!hostedPublicCms) return undefined;
    const timer = window.setTimeout(() => setSlow(true), 4_000);
    return () => window.clearTimeout(timer);
  }, []);

  const [section = 'home', detail] = pathname.split('/').filter(Boolean);
  // Only service detail pages render the service tabs; the listing template hides them.
  const hasTabs = section === 'services' && Boolean(detail);
  const hasGrid = section === 'home' || (section === 'projects' && detail) || hasTabs;
  return <div role="status" aria-label="Loading published content" className={`cms-skeleton cms-skeleton-${section}`}>
    <span className="cms-sr-only">Loading published content…</span>
    {slow && <p className="cms-slow-loading">Still loading. The content service may be starting up.</p>}
    <div aria-hidden="true">
      <div className={`cms-skeleton-hero ${pathname === '/' ? 'is-home' : ''}`}><i />{!hasTabs && <i />}{pathname === '/' && <b />}{hasTabs && <div className="services-tabs-wrapper cms-skeleton-tabs-wrapper"><div className="services-tabs cms-skeleton-tabs">{Array.from({ length: 6 }, (_, index) => <span className="services-tab cms-skeleton-tab" key={index}><b /></span>)}</div></div>}</div>
      <div className="cms-skeleton-content"><div><i /><i /><i /></div><div className="cms-skeleton-image" /></div>
      {hasGrid && <div className="cms-skeleton-cards"><i /><i /><i /></div>}
    </div>
  </div>;
}

export function CmsRoute({ children }) {
  const { pathname, search } = useLocation();
  const pin = new URLSearchParams(search).get('release') || undefined;
  const identity = JSON.stringify([pathname, pin]);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState({ identity, pin });
  if (state.identity !== identity) {
    setState({ identity, pin, site: state.pin === pin ? state.site : undefined });
  }
  const [warning, setWarning] = useState(null);
  const checkNow = useRef(null);
  const current = state.identity === identity ? state : {};
  const releaseId = current.data?.releaseId;

  useEffect(() => {
    const request = new AbortController();
    const load = hostedPublicCms ? loadHostedPublishedRoute : loadPublishedRoute;
    load(pathname, { pin, signal: request.signal }).then(validatePublishedRoute).then(
      (data) => { if (!request.signal.aborted) setState({ identity, pin, data, site: data.site }); },
      (error) => { if (!request.signal.aborted) setState((previous) => ({ identity, pin, site: previous.site, error })); },
    );
    return () => request.abort();
  }, [pathname, identity, pin, retry]);

  useEffect(() => {
    if (!releaseId || pin) return undefined;
    const request = new AbortController();
    const { signal } = request;
    let checking = false;
    const checkVersion = async () => {
      if (checking || document.hidden || signal.aborted) return;
      checking = true;
      try {
        const version = await publishedGet('version', undefined, signal);
        if (version.meta.releaseId !== releaseId) {
          const data = validatePublishedRoute(await loadPublishedRoute(pathname, { signal }));
          if (!signal.aborted) setState({ identity, pin, data, site: data.site });
        }
        if (!signal.aborted) setWarning(null);
      } catch (error) {
        if (signal.aborted) return;
        if (error.status === 404 && error.code === 'not_found') {
          setState((previous) => ({ identity, pin, site: previous.site, error }));
        } else {
          setWarning({ identity, releaseId });
        }
      } finally { checking = false; }
    };
    checkNow.current = checkVersion;
    const timer = window.setInterval(checkVersion, 5000);
    document.addEventListener('visibilitychange', checkVersion);
    window.addEventListener('online', checkVersion);
    window.addEventListener('pageshow', checkVersion);
    return () => {
      request.abort();
      checkNow.current = null;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkVersion);
      window.removeEventListener('online', checkVersion);
      window.removeEventListener('pageshow', checkVersion);
    };
  }, [identity, pathname, pin, releaseId]);

  const data = current.data;
  const error = current.error;
  const context = data ? { ...data, sections: ordered(data.data.sections || []), route: pathname } : current.site ? { site: current.site } : null;
  const message = error?.status === 404 ? 'This page has no published content.'
    : error?.status === 410 ? 'The published content release expired.' : error?.message || 'Published content is unavailable.';
  const placeholder = error ? <section role="alert" className="cms-load-error"><h1>Published content unavailable</h1><p>{message}</p>
    <button type="button" onClick={() => { setState((previous) => ({ identity, pin, site: previous.site })); setRetry((value) => value + 1); }}>Retry</button></section> : <RouteSkeleton key={`${identity}:${retry}`} pathname={pathname} />;
  const warningVisible = data && warning?.identity === identity && warning.releaseId === releaseId;
  return <CmsContext.Provider value={context}>
    {children({ pending: !data, navigation: !context && <PendingNavigation />, placeholder,
      warning: warningVisible && <div role="alert" className="cms-update-warning">Showing the last loaded publication. Unable to check for newly published content. <button type="button" onClick={() => checkNow.current?.()}>Retry</button></div> })}
  </CmsContext.Provider>;
}
