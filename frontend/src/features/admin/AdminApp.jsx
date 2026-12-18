import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import logo from '../../assets/al-masaya/logo-light-surface.webp';
import sidebarLogo from '../../assets/al-masaya/logo-dark-surface.webp';
import { adminRequest, bootstrapSession, login, logout, setSessionExpiredHandler, uploadMedia } from './api/client';
import TypedFields from './editor/TypedFields';
import DraftPreview from './editor/DraftPreview';
import { adminMediaUrl } from './mediaUrl';
import { editorSchema, newResource } from './editor/schemas';
import { withFormCopy } from './editor/formCopyDefaults';
import { AdminFeedbackProvider } from './AdminFeedback';
import { useAdminToast, useConfirmAction } from './feedbackContext';
import { mediaActionMessage, noticePresentation, recordArchiveMessage, recordSaveCopy } from './noticePolicy';
import DraftGuard from './DraftGuard';
import { useGuardedSelection, useUnsavedChanges } from './unsavedChanges';
import './admin.css';

const pageKeys = ['home', 'about', 'services', 'projects', 'careers', 'contact', 'service_detail', 'project_detail'];
const collections = [
  ['hero-slides', 'Hero slides'], ['partners', 'Partners'], ['industries', 'Industries'],
  ['testimonials', 'Testimonials'], ['services', 'Services'], ['projects', 'Projects'], ['media', 'Media'],
];
const singularResource = (title) => title === 'Industries' ? 'industry' : title.toLowerCase().replace(/s$/, '');
const publicWebsiteUrl = import.meta.env.VITE_PUBLIC_SITE_URL || (import.meta.env.DEV ? '/MepReact/' : 'https://anshidkn.github.io/MepReact/');
const navItems = [
  ['/', 'Dashboard', '', '⌂'], ['/pages', 'Pages', 'content.edit', '▣'],
  ['/sections', 'Sections', 'content.edit', '▤'], ['/hero-slides', 'Home hero', 'content.edit', '▦'],
  ['/services', 'Services', 'content.edit', '◇'], ['/projects', 'Projects', 'content.edit', '▧'],
  ['/submissions/careers', 'Careers', 'submissions.review', '♧'], ['/submissions/contact', 'Contact', 'submissions.review', '✉'],
  ['/footer', 'Footer', 'content.edit', '▥'], ['/media', 'Media library', 'content.edit', '▧'],
  ['/site', 'Settings', 'content.edit', '⚙'], ['/staff', 'Users & roles', 'staff.manage', '♙'],
  ['/audit-events', 'Activity logs', ['audit.read', 'audit.content.read'], '◷'],
  ['/partners', 'Partners', 'content.edit', '◇', 'collection'],
  ['/industries', 'Industries', 'content.edit', '◇', 'collection'],
  ['/testimonials', 'Testimonials', 'content.edit', '◇', 'collection'],
];
const hasPermission = (permissions, requirement) => !requirement || (Array.isArray(requirement) ? requirement.some((item) => permissions.includes(item)) : permissions.includes(requirement));
const label = (value) => String(value).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
const identifier = (value) => String(value).split(/([_@.-])/).map((piece, index) => <React.Fragment key={index}>{piece}{/^[_@.-]$/.test(piece) && <wbr />}</React.Fragment>);
const PermissionContext = createContext([]);
const pathPart = (value) => encodeURIComponent(value);
const rows = (value) => Array.isArray(value) ? value : value?.results || value?.items || [];
const editorPlacement = (endpoint) => {
  const parts = endpoint.split('/').filter(Boolean);
  if (parts[0] === 'pages' && parts[2] === 'sections') return `${label(parts[1])} page · ${label(parts[3])} section`;
  if (parts[0] === 'pages') return `${label(parts[1])} page · page title and metadata`;
  if (parts[0] === 'hero-slides') return 'Home page · hero carousel image';
  if (parts[0] === 'services') return 'Services page and service detail';
  if (parts[0] === 'projects') return 'Projects page and project detail';
  if (parts[0] === 'partners') return 'Home page · partners';
  if (parts[0] === 'industries') return 'Home page · industries';
  if (parts[0] === 'testimonials') return 'Home page · testimonials';
  return 'Media library asset';
};

function Notice({ state, children, retry, retryLabel = 'Retry' }) {
  const notify = useAdminToast();
  const { displayState, hasContent, toastMessage } = noticePresentation(state, children);
  useEffect(() => { if (toastMessage) notify?.(toastMessage); }, [toastMessage, notify]);
  if (!hasContent) return null;
  if (toastMessage && notify) return null;
  return <div className={`admin-notice admin-notice-${displayState}`} role={displayState === 'error' ? 'alert' : 'status'}>{children}{retry && <button type="button" onClick={retry}>{retryLabel}</button>}</div>;
}

const loadingRemote = { state: 'loading', data: null, etag: null, meta: null, error: '' };

function useRemote(path, enabled = true) {
  const [remote, setRemote] = useState(loadingRemote);
  const scope = useMemo(() => ({ path }), [path]);
  const activeScope = useRef(null);
  const inFlight = useRef(null);
  const load = useCallback(async () => {
    if (activeScope.current !== scope) return;
    inFlight.current?.abort();
    const request = new AbortController();
    inFlight.current = request;
    setRemote((previous) => ({ ...(previous.scope === scope ? previous : loadingRemote), scope, state: 'loading', error: '' }));
    try {
      const result = await adminRequest(scope.path, { signal: request.signal });
      if (!request.signal.aborted) setRemote({ ...result, scope, state: 'ready', error: '' });
    } catch (error) {
      if (!request.signal.aborted) setRemote({ ...loadingRemote, scope, state: 'error', error: error.message });
    }
  }, [scope]);
  useEffect(() => {
    activeScope.current = enabled ? scope : null;
    let disposed = false;
    if (enabled) queueMicrotask(() => { if (!disposed) void load(); });
    return () => { disposed = true; activeScope.current = null; inFlight.current?.abort(); };
  }, [enabled, scope, load]);
  return [enabled && remote.scope === scope ? remote : loadingRemote, load];
}

function AdminSkeleton({ children, layout = 'editor' }) {
  return <div className={`admin-panel admin-skeleton admin-skeleton-${layout}`} role="status">
    <span className="admin-sr-only">{children}</span><div aria-hidden="true"><i /><i /><i /><i /></div>
  </div>;
}

function LoginScreen({ onLogin }) {
  const [values, setValues] = useState({ login: '', password: '' });
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage('');
    try {
      const session = await login(values.login.trim(), values.password);
      setValues({ login: '', password: '' });
      await onLogin(session);
    } catch (error) { setMessage(error.message); }
    finally { setPending(false); }
  };
  return <main className="admin-login-page"><div className="admin-login-card">
    <img src={logo} alt="AL MASAYA" /><p className="admin-eyebrow">Content management</p>
    <h1>Sign in to MEP Manage</h1><p>Use your staff account to manage published site content.</p>
    <form onSubmit={submit}>
      <label htmlFor="admin-login">Username or email</label><input id="admin-login" autoComplete="username" required value={values.login} onChange={(event) => setValues((old) => ({ ...old, login: event.target.value }))} />
      <label htmlFor="admin-password">Password</label><input id="admin-password" type="password" autoComplete="current-password" required value={values.password} onChange={(event) => setValues((old) => ({ ...old, password: event.target.value }))} />
      <Notice state="error">{message}</Notice><button className="admin-primary" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </div></main>;
}

function AdminShell({ user, permissions, onLogout, children }) {
  const guard = useGuardedSelection();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef(null);
  const sidebar = useRef(null);
  const visible = navItems.filter(([, , permission]) => hasPermission(permissions, permission));
  const mainLinks = visible.filter(([, , , , group]) => group !== 'collection');
  const collectionLinks = visible.filter(([, , , , group]) => group === 'collection');
  const menuIsOpen = menuOpen;
  const closeNavigation = () => {
    if (!menuOpen) return;
    setMenuOpen(false);
    requestAnimationFrame(() => document.getElementById('admin-main')?.focus());
  };
  useEffect(() => { if (menuIsOpen) sidebar.current?.querySelector('a')?.focus(); }, [menuIsOpen]);
  return <div className="admin-shell" onKeyDown={(event) => {
    if (event.key === 'Escape' && menuIsOpen) { setMenuOpen(false); menuButton.current?.focus(); }
    if (event.key === 'Tab' && menuIsOpen) {
      const links = [...sidebar.current.querySelectorAll('a')];
      if (event.shiftKey && document.activeElement === links[0]) { event.preventDefault(); links.at(-1).focus(); }
      else if (!event.shiftKey && document.activeElement === links.at(-1)) { event.preventDefault(); links[0].focus(); }
    }
  }}>
    <a className="admin-skip" href="#admin-main">Skip to content</a>
    <aside ref={sidebar} className={`admin-sidebar ${menuIsOpen ? 'is-open' : ''}`} id="admin-navigation" aria-label="Admin navigation">
      <Link to="/" className="admin-brand" onClick={closeNavigation}><img src={sidebarLogo} alt="AL MASAYA — MEP Contracting & Engineering" /></Link>
      <nav aria-label="Admin sections"><span className="admin-nav-label">Workspace</span>{mainLinks.map(([href, title, , icon]) => <NavLink key={href} end={href === '/'} to={href} onClick={closeNavigation}><span className="admin-nav-icon" aria-hidden="true">{icon}</span>{title}</NavLink>)}</nav>
      {collectionLinks.length > 0 && <nav className="admin-sidebar-extra" aria-label="Content collections"><span className="admin-nav-label">Content collections</span>{collectionLinks.map(([href, title, , icon]) => <NavLink key={href} to={href} onClick={closeNavigation}><span className="admin-nav-icon" aria-hidden="true">{icon}</span>{title}</NavLink>)}</nav>}
    </aside>
    {menuIsOpen && <button type="button" className="admin-scrim" aria-label="Close navigation" onClick={() => { setMenuOpen(false); menuButton.current?.focus(); }} />}
    <div className="admin-main-column"><header className="admin-topbar">
      <button ref={menuButton} type="button" className="admin-menu-toggle" aria-label={menuIsOpen ? 'Close navigation' : 'Open navigation'} aria-controls="admin-navigation" aria-expanded={menuIsOpen} onClick={() => setMenuOpen((open) => !open)}>☰</button>
      <span className="admin-topbar-title"><span aria-hidden="true">◎</span> MEP Website Admin <small>CMS</small></span><a className="admin-view-site" href={publicWebsiteUrl} target="_blank" rel="noreferrer">View website ↗</a><span className="admin-user">{user?.displayName || 'Staff'}</span>
      <button type="button" className="admin-quiet" onClick={() => guard(onLogout)}>Log out</button>
    </header><main id="admin-main" tabIndex="-1" className="admin-content">{children}</main></div>
  </div>;
}

function Overview() {
  const permissions = useContext(PermissionContext);
  const [remote, reload] = useRemote('/overview');
  const [media, reloadMedia] = useRemote('/media?limit=1&offset=0', permissions.includes('content.edit'));
  if (remote.state === 'loading' || (remote.state === 'ready' && permissions.includes('content.edit') && media.state === 'loading')) return <AdminSkeleton layout="dashboard">Loading overview…</AdminSkeleton>;
  if (remote.state === 'error') return <Notice state="error" retry={reload}>{remote.error}</Notice>;
  const content = remote.data?.content || {};
  const numbers = [
    ['Published services', content.services?.published, '/services'],
    ['Published projects', content.projects?.published, '/projects'],
    ['Service drafts', content.services?.draft, '/services'],
    ['Project drafts', content.projects?.draft, '/projects'],
    ['Media files', media.meta?.total, '/media'],
    ['Pending media', content.pendingMedia, '/media'],
  ].filter(([, value]) => typeof value === 'number' && permissions.includes('content.edit'));
  const events = rows(remote.data?.recentAuditEvents || remote.data?.recentEvents);
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Workspace</p><h1>Dashboard Overview</h1><p>Manage MEP website content, review activity, and take quick actions.</p></div>
    {permissions.includes('content.edit') && media.state === 'error' && <Notice state="error" retry={reloadMedia}>{media.error}</Notice>}
    {numbers.length ? <div className="admin-stats">{numbers.map(([key, value, href]) => <Link className="admin-stat" to={href} key={key}><span>{key}</span><strong>{value}</strong><small>View records →</small></Link>)}</div> : <div className="admin-panel">No overview counts are available for this account.</div>}
    <div className="admin-workspace admin-dashboard-panels"><section className="admin-panel"><div className="admin-panel-heading"><h2>Recent activity</h2>{hasPermission(permissions, ['audit.read', 'audit.content.read']) && <Link to="/audit-events">View all</Link>}</div>{events.length ? <ul className="admin-activity">{events.map((event, index) => <li key={event.id || index}><strong>{label(event.action || 'Activity')}</strong><span>{event.createdAt ? new Date(event.createdAt).toLocaleString() : ''}</span></li>)}</ul> : <p>No recent activity is available for this account.</p>}</section>
      <section className="admin-panel"><h2>Quick actions</h2><div className="admin-quick-actions">{permissions.includes('content.edit') && <><Link to="/pages">▣ Manage pages</Link><Link to="/sections">▤ Edit sections</Link><Link to="/media">▧ Upload media</Link></>}{permissions.includes('submissions.review') && <Link to="/submissions/contact">✉ Review messages</Link>}<a href={publicWebsiteUrl} target="_blank" rel="noreferrer">↗ View website</a></div></section></div>
  </>;
}

function useSectionLists() {
  const [groups, setGroups] = useState({});
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    Promise.allSettled(pageKeys.map((key) => adminRequest(`/pages/${key}/sections`, { signal: request.signal }))).then((results) => {
      if (request.signal.aborted) return;
      const groups = {};
      const failures = [];
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') groups[pageKeys[index]] = rows(result.value.data);
        else failures.push(result.reason);
      });
      setGroups(groups);
      setError(failures.length ? `${failures.length} section lists could not be loaded. ${failures[0].message}` : '');
    });
    return () => request.abort();
  }, [attempt]);
  return { groups, error, retry: () => { setError(''); setAttempt((value) => value + 1); } };
}

function PageDirectory() {
  const guard = useGuardedSelection();
  const [selected, setSelected] = useState('home');
  const [expanded, setExpanded] = useState(['home']);
  const { groups: sections, error, retry } = useSectionLists();
  const toggle = (key) => setExpanded((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]);
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Content management</p><h1>Pages Management</h1><p>Organize the eight supported page templates and their sections.</p></div>
    <div className="admin-toolbar"><button type="button" onClick={() => setExpanded(pageKeys)}>Expand all</button><button type="button" onClick={() => setExpanded([])}>Collapse all</button><span className="admin-muted">The baseline page and section set is fixed by the CMS contract.</span></div>
    <Notice state="error" retry={retry}>{error}</Notice><div className="admin-workspace"><section className="admin-panel admin-tree-panel" aria-label="Page tree"><h2>Pages — page tree</h2><ul className="admin-tree">{pageKeys.map((key) => <li key={key}>
      <div className={`admin-tree-row ${selected === key ? 'is-selected' : ''}`}><button type="button" className="admin-tree-toggle" aria-label={`${expanded.includes(key) ? 'Collapse' : 'Expand'} ${label(key)}`} aria-expanded={expanded.includes(key)} onClick={() => toggle(key)}>{expanded.includes(key) ? '⌄' : '›'}</button><button type="button" className="admin-tree-select" onClick={() => { if (selected !== key) guard(() => setSelected(key)); }}>▣ {label(key)}</button><span className="admin-status">{sections[key]?.length ?? '…'} sections</span><Link to={`/pages/${key}`} aria-label={`Open ${label(key)} page editor`}>↗</Link></div>
      {expanded.includes(key) && <ul>{!sections[key] && !error && <li><AdminSkeleton layout="list">Loading sections…</AdminSkeleton></li>}{sections[key]?.map((section) => <li key={section.key}><Link className="admin-tree-child" to={`/pages/${key}/sections/${section.key}`}>▤ {label(section.key)} <span>{section.enabled ? 'Enabled' : 'Disabled'}</span></Link></li>)}</ul>}
    </li>)}</ul></section><section className="admin-workspace-editor" aria-label="Selected page editor"><RecordEditor key={selected} endpoint={`/pages/${selected}`} title={`${label(selected)} page`} embedded /><Link className="admin-secondary-link" to={`/pages/${selected}`}>Manage section order and full page →</Link></section></div>
  </>;
}

function SectionDirectory() {
  const guard = useGuardedSelection();
  const [selected, setSelected] = useState(null);
  const [expanded, setExpanded] = useState(['home']);
  const { groups: grouped, error, retry } = useSectionLists();
  const active = selected || (grouped.home?.length ? ['home', grouped.home[0].key] : null);
  const toggle = (key) => setExpanded((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]);
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Content management</p><h1>Sections Management</h1><p>Edit the 44 supported section instances with typed fields and media controls.</p></div>
    <div className="admin-toolbar"><button type="button" onClick={() => setExpanded(pageKeys)}>Expand all</button><button type="button" onClick={() => setExpanded([])}>Collapse all</button><span className="admin-muted">Sections publish with their parent page.</span></div>
    <Notice state="error" retry={retry}>{error}</Notice><div className="admin-workspace"><section className="admin-panel admin-tree-panel" aria-label="Section tree"><h2>Reusable sections</h2><ul className="admin-tree">{pageKeys.map((key) => <li key={key}><div className="admin-tree-row"><button type="button" className="admin-tree-toggle" aria-label={`${expanded.includes(key) ? 'Collapse' : 'Expand'} ${label(key)}`} aria-expanded={expanded.includes(key)} onClick={() => toggle(key)}>{expanded.includes(key) ? '⌄' : '›'}</button><strong>▣ {label(key)}</strong><span className="admin-status">{grouped[key]?.length ?? '…'}</span></div>{expanded.includes(key) && <ul>{!grouped[key] && !error && <li><AdminSkeleton layout="list">Loading sections…</AdminSkeleton></li>}{grouped[key]?.map((section) => <li key={section.key}><button type="button" className={`admin-tree-child ${active?.[0] === key && active?.[1] === section.key ? 'is-selected' : ''}`} onClick={() => { if (active?.[0] !== key || active?.[1] !== section.key) guard(() => setSelected([key, section.key])); }}>▤ {label(section.key)} <span>{section.enabled ? 'Enabled' : 'Disabled'}</span></button></li>)}</ul>}</li>)}</ul></section>
      <section className="admin-workspace-editor" aria-label="Selected section editor">{active ? <><RecordEditor key={active.join('.')} endpoint={`/pages/${active[0]}/sections/${active[1]}`} publishEndpoint={`/pages/${active[0]}`} title={`${label(active[0])} · ${label(active[1])}`} embedded /><Link className="admin-secondary-link" to={`/pages/${active[0]}`}>Manage section order →</Link></> : !Object.keys(grouped).length && !error ? <AdminSkeleton>Loading selected section…</AdminSkeleton> : <div className="admin-panel">Choose a section to edit.</div>}</section></div>
  </>;
}

function HeroSlideThumbnail({ image }) {
  const [failedUrl, setFailedUrl] = useState('');
  return <div className="admin-hero-slide-thumb">{image?.url && image.url !== failedUrl
    ? <img src={adminMediaUrl(image.url)} alt="" loading="lazy" onError={() => setFailedUrl(image.url)} style={image.focalPoint ? { objectPosition: `${image.focalPoint.x * 100}% ${image.focalPoint.y * 100}%` } : undefined} />
    : <span role="img" aria-label="Slide preview unavailable">Preview unavailable</span>}</div>;
}

function slideImageSignature(image) {
  let url = image?.url || null;
  if (url) {
    try { url = new URL(url, window.location.origin).href; }
    catch { /* Preserve the supplied value for comparison. */ }
  }
  return JSON.stringify({ id: image?.id ?? null, url, alt: image?.alt ?? '',
    width: image?.width ?? null, height: image?.height ?? null,
    focalPoint: image?.focalPoint ? { x: image.focalPoint.x, y: image.focalPoint.y } : null });
}

function useHeroSlideDetails(resource, data) {
  const [details, setDetails] = useState({ records: null, filenames: {}, publication: 'loading', published: [] });
  useEffect(() => {
    if (resource !== 'hero-slides' || !Array.isArray(data)) return undefined;
    let active = true;
    const ids = [...new Set(data.map((item) => item.image?.id).filter(Boolean))];
    const loadPublished = async () => {
      const result = [];
      let release = '';
      for (let offset = 0; ; offset += 50) {
        const query = new URLSearchParams({ limit: '50', offset: String(offset) });
        if (release) query.set('release', release);
        const response = await fetch(`/api/v1/public/hero-slides?${query}`, { credentials: 'same-origin', cache: 'no-store' });
        if (!response.ok) throw new Error('Published slides unavailable');
        const payload = await response.json();
        if (!Array.isArray(payload.data) || !Number.isInteger(payload.meta?.total)) throw new Error('Published slide response is invalid');
        release = payload.meta.releaseId;
        result.push(...payload.data);
        if (result.length >= payload.meta.total) return result;
        if (!payload.data.length) throw new Error('Published slide collection is incomplete');
      }
    };
    Promise.allSettled([
      Promise.all(ids.map(async (id) => {
        try { return [id, (await adminRequest(`/media/${pathPart(id)}`)).data?.originalFilename || '']; }
        catch { return [id, '']; }
      })),
      loadPublished(),
    ]).then(([media, published]) => {
      if (!active) return;
      setDetails({ records: data, filenames: media.status === 'fulfilled' ? Object.fromEntries(media.value) : {},
        publication: published.status === 'fulfilled' ? 'ready' : 'unavailable',
        published: published.status === 'fulfilled' ? published.value : [] });
    });
    return () => { active = false; };
  }, [resource, data]);
  return details.records === data ? details : { filenames: {}, publication: 'loading', published: [] };
}

function ResourceList({ resource, title }) {
  const confirmAction = useConfirmAction();
  const [remote, reload] = useRemote(`/${resource}`);
  const [action, setAction] = useState('');
  const [actionError, setActionError] = useState(false);
  const [orderDraft, setOrderDraft] = useState(null);
  const permissions = useContext(PermissionContext);
  useUnsavedChanges(Boolean(orderDraft));
  const items = orderDraft || rows(remote.data);
  const isCollection = ['hero-slides', 'partners', 'industries', 'testimonials'].includes(resource);
  const isDomainList = ['services', 'projects'].includes(resource);
  const slideDetails = useHeroSlideDetails(resource, remote.data);
  const move = (index, direction) => {
    const next = [...items];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setOrderDraft(next);
  };
  const ordering = action === 'Saving order…';
  const saveOrder = async () => {
    if (ordering || !orderDraft) return;
    setAction('Saving order…'); setActionError(false);
    try {
      if (!remote.etag) throw new Error('The server did not provide a collection ETag. Reload before ordering.');
      await adminRequest(`/${resource}/order`, { method: 'PATCH', body: isDomainList
        ? { slugs: items.map((item) => item.slug) } : { ids: items.map((item) => item.id) }, etag: remote.etag });
      setOrderDraft(null); await reload(); setAction('Order saved.');
    } catch (error) { setAction(error.message); setActionError(true); }
  };
  const archiveSlide = async (item, index) => {
    const imageLabel = item.image?.alt?.trim() || slideDetails.filenames[item.image?.id] || `Slide ${index + 1}`;
    confirmAction({ title: `Archive slide ${index + 1}?`, description: `${imageLabel} will leave the draft. The public website keeps its current slides until you publish the collection.`, confirmLabel: 'Archive slide', destructive: true, action: async () => {
      setAction('Archiving slide…'); setActionError(false);
      try {
      const current = await adminRequest(`/hero-slides/${pathPart(item.id)}`);
      if (!current.etag) throw new Error('The server did not provide a slide ETag. Reload before archiving.');
      await adminRequest(`/hero-slides/${pathPart(item.id)}`, { method: 'DELETE', etag: current.etag });
      await reload(); setAction('Slide archived in the draft. Publish the collection to update the website.');
      } catch (error) { setAction(error.message); setActionError(true); throw error; }
    } });
  };
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Content library</p><h1>{title}</h1><p>{items.length ? `${items.length} records available` : 'Records from the MEP API'}</p>{resource === 'hero-slides' && <p>Slide images and their order are published here. The heading, description, and button are shared across slides and are edited in the Home hero section.</p>}</div>
    {resource !== 'media' && <div className="admin-toolbar"><Link className="admin-action-link" to={`/${resource}/new`}>Add {singularResource(title)}</Link></div>}
    {(isCollection || isDomainList) && remote.state === 'ready' && <div className="admin-toolbar">{orderDraft && <><button type="button" disabled={ordering} onClick={saveOrder}>Save order</button><button type="button" disabled={ordering} onClick={() => setOrderDraft(null)}>Cancel reorder</button></>}{permissions.includes('content.publish') && <button type="button" disabled={Boolean(orderDraft)} onClick={() => confirmAction({ title: `Publish ${title.toLowerCase()}?`, description: isDomainList ? 'The saved list order will become visible on the public website.' : 'The saved collection draft will become visible on the public website.', confirmLabel: isDomainList ? 'Publish order' : 'Publish collection', action: async () => {
      setAction('Publishing…'); setActionError(false);
      try {
        if (!remote.etag) throw new Error('The server did not provide a collection ETag. Reload before publishing.');
        await adminRequest(`/${resource}/${isDomainList ? 'publish-order' : 'publish'}`, { method: 'POST', etag: remote.etag }); await reload(); setAction(isDomainList ? 'List order published.' : 'Collection published.');
      }
      catch (error) { setAction(error.message); setActionError(true); throw error; }
    } })}>{isDomainList ? 'Publish list order' : 'Publish collection'}</button>}</div>}
    {(isCollection || isDomainList) && action && <Notice state={actionError ? 'error' : action.endsWith('…') ? 'pending' : 'success'}>{action}</Notice>}
    {remote.state === 'loading' && <AdminSkeleton>Loading {title.toLowerCase()}…</AdminSkeleton>}
    {remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
    {remote.state === 'ready' && (items.length ? <div className="admin-card-grid">{items.map((item, index) => {
      const id = item.slug || item.id;
      const name = item.cardTitle || item.title || item.displayName || item.name || item.originalFilename || id;
       if (resource === 'hero-slides') {
         const imageLabel = item.image?.alt?.trim() || slideDetails.filenames[item.image?.id] || 'Unlabeled image';
         const publishedIndex = slideDetails.published.findIndex((entry) => entry.id === item.id);
         const publication = slideDetails.publication === 'unavailable' ? 'Publication status unavailable'
           : slideDetails.publication === 'loading' ? 'Checking publication…'
             : publishedIndex < 0 ? 'Not published'
               : publishedIndex !== index || slideImageSignature(slideDetails.published[publishedIndex]?.image) !== slideImageSignature(item.image) ? 'Draft changes pending' : 'Published';
         return <div className="admin-list-card admin-hero-slide-card" key={id}>
           <HeroSlideThumbnail image={item.image} />
           <div className="admin-hero-slide-info"><strong>Slide {index + 1}</strong><span className="admin-hero-slide-label">{imageLabel}</span><span className="admin-hero-slide-status">{publication}</span></div>
           <div className="admin-item-actions"><Link to={`/${resource}/${pathPart(id)}`} aria-label={`Edit slide ${index + 1} image: ${imageLabel}`}>Edit image</Link><button type="button" aria-label={`Move slide ${index + 1} up: ${imageLabel}`} disabled={ordering || index === 0} onClick={() => move(index, -1)}>Move up</button><button type="button" aria-label={`Move slide ${index + 1} down: ${imageLabel}`} disabled={ordering || index === items.length - 1} onClick={() => move(index, 1)}>Move down</button><button type="button" aria-label={`Archive slide ${index + 1}: ${imageLabel}`} disabled={Boolean(orderDraft) || items.length <= 1} onClick={() => archiveSlide(item, index)}>Archive</button></div>
         </div>;
       }
       return <div className="admin-list-card" key={id}><Link to={`/${resource}/${pathPart(id)}`}><strong>{name}</strong></Link><span>{item.status || item.state || item.category || label(resource)} →</span>
        {(isCollection || isDomainList) && <div className="admin-item-actions"><button type="button" disabled={ordering || index === 0} onClick={() => move(index, -1)}>Move up</button><button type="button" disabled={ordering || index === items.length - 1} onClick={() => move(index, 1)}>Move down</button></div>}</div>;
    })}</div> : <div className="admin-panel">No records are available.</div>)}
  </>;
}

function ResourceCreate({ resource, title }) {
  const navigate = useNavigate();
  const notify = useAdminToast();
  const [collection, reloadCollection] = useRemote(`/${resource}`);
  const [draft, setDraft] = useState(() => newResource(resource));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState(0);
  const [fieldErrors, setFieldErrors] = useState({});
  const [changed, setChanged] = useState(false);
  const clearDirty = useUnsavedChanges(changed);
  const schema = editorSchema(`/${resource}/new`);
  const change = (path, value) => { setChanged(true); setFieldErrors({}); setDraft((previous) => updatedObject(previous, path, value)); };
  const save = async () => {
    if (pending || collection.state !== 'ready') return;
    setPending(true); setError('');
    try {
      if (!collection.etag) throw new Error('The server did not provide a collection ETag. Reload before creating.');
      const result = await adminRequest(`/${resource}`, { method: 'POST', body: draft, etag: collection.etag });
      const id = result.data?.slug || result.data?.id;
      if (!id) throw new Error('The server created a record without returning its identifier. Reload the collection.');
      notify?.(`${label(singularResource(title))} draft created. ${['hero-slides', 'partners', 'industries', 'testimonials'].includes(resource) ? 'Publish the collection separately.' : 'Publish this record separately.'}`);
      clearDirty();
      navigate(`/${resource}/${pathPart(id)}`, { replace: true });
    } catch (cause) { setError(cause.message); setErrorStatus(cause.status || 0); setFieldErrors(cause.fields || {}); }
    finally { setPending(false); }
  };
  if (!draft || !schema) return <div className="admin-panel" role="alert">This resource cannot be created here.</div>;
  return <><div className="admin-page-heading"><p className="admin-eyebrow">New draft</p><h1>Add {singularResource(title)}</h1></div>
    {collection.state === 'error' && <Notice state="error" retry={reloadCollection}>{collection.error}</Notice>}
    <Notice state="error" retry={errorStatus === 409 ? reloadCollection : undefined} retryLabel="Reload collection version">{error}{Object.entries(fieldErrors).length > 0 && <ul>{Object.entries(fieldErrors).map(([key, messages]) => <li key={key}>{label(key)}: {Array.isArray(messages) ? messages.join(' ') : String(messages)}</li>)}</ul>}</Notice><div className="admin-panel admin-editor" inert={pending}><TypedFields schema={resource === 'services' || resource === 'projects' ? { slug: { kind: 'text', label: 'Slug' }, ...schema } : schema} value={draft} onChange={change} errors={fieldErrors} /></div>
    <div className="admin-toolbar"><button type="button" className="admin-primary" disabled={pending || collection.state !== 'ready' || !collection.etag} onClick={save}>{pending ? 'Creating…' : 'Create draft'}</button><Link to={`/${resource}`}>Cancel</Link></div>
  </>;
}

const immutableKeys = new Set(['id', 'slug', 'key', 'type', 'sourceKey', 'draftVersion', 'createdAt', 'updatedAt', 'updatedBy', 'publishedAt', 'revisionId', 'releaseId', 'status', 'publicationStatus']);
function updatedObject(source, path, value) {
  const copy = structuredClone(source);
  let target = copy;
  for (const key of path.slice(0, -1)) target = target[key];
  target[path[path.length - 1]] = value;
  return copy;
}

function editablePatch(original, edited) {
  return Object.fromEntries(Object.entries(edited).filter(([key, value]) => !immutableKeys.has(key) && key !== 'order' && JSON.stringify(value) !== JSON.stringify(original[key])));
}

function withGalleryAlt(endpoint, data) {
  if (!endpoint.startsWith('/projects/') || !Array.isArray(data?.gallery)) return data;
  return { ...data, gallery: data.gallery.map((item) => ({ ...item, altOverride: item.altOverride ?? item.media?.alt ?? '' })) };
}

function RecordEditor({ endpoint, title, publishEndpoint = endpoint, canPublish = true, editableFields, canDelete = false, externalRemote, externalReload, embedded = false, schemaOverride, onSaved }) {
  const confirmAction = useConfirmAction();
  const notify = useAdminToast();
  const permissions = useContext(PermissionContext);
  const navigate = useNavigate();
  const allowPublish = canPublish && permissions.includes('content.publish');
  const aggregateLabel = publishEndpoint === endpoint ? '' : publishEndpoint.startsWith('/pages/') ? ' page' : ' collection';
  const [ownedRemote, ownedReload] = useRemote(endpoint, !externalRemote);
  const remote = externalRemote || ownedRemote;
  const reload = externalReload || ownedReload;
  const [draft, setDraft] = useState(null);
  const [notice, setNotice] = useState({ state: '', message: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [preview, setPreview] = useState(null);
  const [revisions, setRevisions] = useState(null);
  const original = withGalleryAlt(endpoint, remote.data);
  const current = draft || withFormCopy(endpoint, original);
  const schema = schemaOverride || editorSchema(endpoint);
  const dirty = Boolean(original && draft && Object.keys(editablePatch(original, draft)).length);
  const approvedCopyPending = Boolean(original?.content && !original.content.formCopy && current?.content?.formCopy);
  const canSave = !original?.archived && (dirty || approvedCopyPending);
  const mediaPoint = editableFields && current?.focalPoint;
  const saveCopy = recordSaveCopy(Boolean(editableFields));
  const validMediaPoint = !mediaPoint || ['x', 'y'].every((axis) => typeof mediaPoint[axis] === 'number' && Number.isFinite(mediaPoint[axis]) && mediaPoint[axis] >= 0 && mediaPoint[axis] <= 1);

  useUnsavedChanges(dirty);

  const change = (path, value) => { setFieldErrors({}); setDraft((previous) => updatedObject(previous || current, path, value)); };
  const changeMediaPoint = (axis, raw) => {
    const next = { x: current.focalPoint?.x ?? '', y: current.focalPoint?.y ?? '', [axis]: raw === '' ? '' : Number(raw) };
    change(['focalPoint'], next.x === '' && next.y === '' ? null : next);
  };
  const save = async () => {
    const patch = editablePatch(original, current);
    if (!Object.keys(patch).length || !validMediaPoint || notice.state === 'pending' || remote.state !== 'ready') return;
    setNotice({ state: 'pending', message: saveCopy.pending });
    try {
      if (!remote.etag && !editableFields) throw new Error('The server did not provide a draft ETag. Reload before saving.');
      await adminRequest(endpoint, { method: 'PATCH', body: patch, etag: remote.etag });
      setDraft(null); await reload();
      onSaved?.();
      setFieldErrors({});
      setNotice({ state: 'success', message: saveCopy.success });
    } catch (error) { setFieldErrors(error.fields || {}); setNotice({ state: 'error', message: error.message, status: error.status }); }
  };
  const runAction = async (suffix, titleText) => {
    setNotice({ state: 'pending', message: `${titleText}…` });
    try {
      const aggregate = publishEndpoint === endpoint ? remote : await adminRequest(publishEndpoint);
      if (!aggregate.etag) throw new Error('The server did not provide an aggregate ETag. Reload before publishing.');
      const result = await adminRequest(`${publishEndpoint}${suffix}`, { method: 'POST', etag: aggregate.etag });
      await reload(); setDraft(null);
      setNotice({ state: 'success', message: `${titleText} complete${result.data?.releaseId ? ` — release ${result.data.releaseId}` : ''}.` });
    } catch (error) { setFieldErrors(error.fields || {}); setNotice({ state: 'error', message: error.message, status: error.status }); throw error; }
  };
  const remove = async () => {
    confirmAction({ title: `Archive ${displayTitle}?`, description: 'The record leaves the draft. Referenced published content and retained releases remain protected by Django.', confirmLabel: 'Archive record', destructive: true, action: async () => {
      setNotice({ state: 'pending', message: 'Archiving record…' });
      try {
      if (!remote.etag) throw new Error('The server did not provide an item ETag. Reload before removing.');
      const result = await adminRequest(endpoint, { method: 'DELETE', etag: remote.etag });
      notify?.(recordArchiveMessage(result, displayTitle));
      navigate(`/${endpoint.split('/')[1]}`, { replace: true });
      } catch (error) { setNotice({ state: 'error', message: error.message, status: error.status }); throw error; }
    } });
  };
  if (remote.state === 'loading') return <AdminSkeleton>Loading {title.toLowerCase()}…</AdminSkeleton>;
  if (remote.state === 'error') return <Notice state="error" retry={reload}>{remote.error}</Notice>;
  if (!current || typeof current !== 'object') return <div className="admin-panel">No editable record is available.</div>;
  const displayTitle = endpoint.startsWith('/hero-slides/') ? `Hero slide image · ${current.image?.alt || 'Unlabeled image'}`
    : endpoint.startsWith('/media/') ? current.originalFilename || 'Media details' : title;
  return <><div className={embedded ? 'admin-embedded-heading' : 'admin-page-heading'}><p className="admin-eyebrow">{editableFields ? 'Media metadata' : 'Draft editor'}</p>{embedded ? <h2>{displayTitle}</h2> : <h1>{displayTitle}</h1>}<p>{editorPlacement(endpoint)} · {current.archived ? 'Archived' : editableFields ? 'Active media' : current.visible === false ? 'Unpublished draft' : 'Editing draft'}{dirty ? ' · Unsaved changes' : ''}</p></div>
    {approvedCopyPending && <p className="admin-notice" role="status">This older form draft needs the approved field copy saved before publication.</p>}
    <div className="admin-toolbar"><button type="button" className="admin-primary" disabled={!canSave || !validMediaPoint || notice.state === 'pending'} onClick={save}>{saveCopy.action}</button>
      {canPublish && <button type="button" disabled={canSave || notice.state === 'pending'} onClick={async () => { try { const result = await adminRequest(`${publishEndpoint}/preview`); setPreview(result.data); setNotice({ state: '', message: '' }); } catch (error) { setFieldErrors(error.fields || {}); setNotice({ state: 'error', message: error.message, status: error.status }); } }}>Preview{aggregateLabel}</button>}
      {allowPublish && <>
      <button type="button" disabled={canSave || notice.state === 'pending'} onClick={() => confirmAction({ title: `Publish ${displayTitle}?`, description: `The saved ${aggregateLabel.trim() || 'draft'} will become visible on the public website.`, confirmLabel: 'Publish', action: () => runAction('/publish', 'Publish') })}>Publish{aggregateLabel}</button>
      <button type="button" onClick={async () => { try { const result = await adminRequest(`${publishEndpoint}/revisions`); setRevisions(rows(result.data)); } catch (error) { setNotice({ state: 'error', message: error.message }); } }}>History</button></>}
      {canDelete && <button type="button" disabled={canSave || notice.state === 'pending'} onClick={remove}>{editableFields ? 'Delete media' : 'Archive record'}</button>}
    </div><Notice state={notice.state} retry={notice.status === 409 ? () => { setDraft(null); setFieldErrors({}); reload(); } : undefined} retryLabel="Discard edits and reload">{notice.message}{Object.entries(fieldErrors).length > 0 && <ul>{Object.entries(fieldErrors).map(([key, messages]) => <li key={key}>{label(key)}: {Array.isArray(messages) ? messages.join(' ') : String(messages)}</li>)}</ul>}</Notice>
    <fieldset className="admin-panel admin-editor" disabled={notice.state === 'pending'}>{editableFields ? <>
      {current.url && <img className="admin-media-preview" src={adminMediaUrl(current.url)} alt={current.alt || 'Selected media preview'} />}
      <p>{current.originalFilename} · {current.width && current.height ? `${current.width} × ${current.height}` : 'Dimensions unavailable'} · {current.mime || 'Type unavailable'}{current.bytes ? ` · ${(current.bytes / 1024).toFixed(0)} KB` : ''}</p>
      <p className="admin-muted">{current.origin === 'bundled' ? 'Original bundled asset' : current.origin === 'uploaded' ? 'Uploaded content' : 'External asset'} · {current.purposes?.map(label).join(', ') || 'Unclassified'}</p>
      <div className="admin-fields"><label htmlFor="media-detail-alt">Alternative text</label><input id="media-detail-alt" maxLength={500} value={current.alt || ''} onChange={(event) => change(['alt'], event.target.value)} />
        <fieldset><legend>Focal point (optional)</legend><label htmlFor="media-focal-x">Horizontal, 0 to 1</label><input id="media-focal-x" type="number" min="0" max="1" step="0.01" value={current.focalPoint?.x ?? ''} onChange={(event) => changeMediaPoint('x', event.target.value)} />
          <label htmlFor="media-focal-y">Vertical, 0 to 1</label><input id="media-focal-y" type="number" min="0" max="1" step="0.01" value={current.focalPoint?.y ?? ''} onChange={(event) => changeMediaPoint('y', event.target.value)} /></fieldset>
        {!validMediaPoint && <p role="alert">Enter both focal coordinates between 0 and 1, or clear both.</p>}</div>
    </> : <TypedFields schema={schema} value={current} onChange={change} errors={fieldErrors} />}</fieldset>
    {preview && <section className="admin-panel"><h2>Private preview</h2><DraftPreview data={preview} /><button type="button" onClick={() => setPreview(null)}>Close preview</button></section>}
    {revisions && <section className="admin-panel"><h2>Revisions</h2>{revisions.length ? <ul>{revisions.map((revision) => <li key={revision.id}><span>{revision.createdAt || revision.revisionNumber || revision.id}</span> <button type="button" disabled={dirty || notice.state === 'pending'} onClick={() => confirmAction({ title: 'Restore this revision?', description: `Revision ${revision.createdAt || revision.revisionNumber || revision.id} will be copied to a new draft. The public website will not change until you publish.`, confirmLabel: 'Restore to draft', action: () => runAction(`/restore/${pathPart(revision.id)}`, 'Restore') })}>Restore to draft</button></li>)}</ul> : <p>No revisions are available.</p>}</section>}
  </>;
}

function PageEditor() {
  const { pageKey } = useParams();
  const [remote, reload] = useRemote(`/pages/${pageKey}/sections`);
  const [parent, reloadParent] = useRemote(`/pages/${pageKey}`);
  const [orderMessage, setOrderMessage] = useState('');
  const [orderError, setOrderError] = useState(false);
  const sections = rows(remote.data);
  const ordering = orderMessage === 'Saving section order…';
  const moveSection = async (index, direction) => {
    if (ordering || parent.state !== 'ready' || remote.state !== 'ready') return;
    const next = [...sections];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setOrderMessage('Saving section order…'); setOrderError(false);
    try {
      if (!parent.etag) throw new Error('The page ETag is unavailable. Reload before ordering sections.');
      await adminRequest(`/pages/${pageKey}/section-order`, { method: 'PATCH', body: { sectionKeys: next.map((section) => section.key) }, etag: parent.etag });
      await Promise.all([reload(), reloadParent()]); setOrderMessage('Section order saved.');
    } catch (error) { setOrderMessage(error.message); setOrderError(true); }
  };
  return <><RecordEditor key={pageKey} endpoint={`/pages/${pageKey}`} title={`${label(pageKey)} page`} externalRemote={parent} externalReload={reloadParent} />
    <section className="admin-panel"><h2>Sections</h2>
      {remote.state === 'loading' && <AdminSkeleton layout="list">Loading sections…</AdminSkeleton>}
      {remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
      {remote.state === 'ready' && (sections.length ? <div className="admin-card-grid">{sections.map((section, index) => <div className="admin-list-card" key={section.key}><Link to={`/pages/${pageKey}/sections/${section.key}`}><strong>{label(section.key)}</strong></Link><span>{section.enabled ? 'Enabled' : 'Disabled'} · {section.type}</span><div className="admin-item-actions"><button type="button" disabled={ordering || parent.state !== 'ready' || index === 0} onClick={() => moveSection(index, -1)}>Move up</button><button type="button" disabled={ordering || parent.state !== 'ready' || index === sections.length - 1} onClick={() => moveSection(index, 1)}>Move down</button></div></div>)}</div> : <p>No sections are available.</p>)}
      <Notice state={orderError ? 'error' : 'success'}>{orderMessage}</Notice>
    </section>
  </>;
}

function MediaLibrary() {
  const guard = useGuardedSelection();
  const pageSize = 12;
  const [file, setFile] = useState(null);
  const [alt, setAlt] = useState('');
  useUnsavedChanges(Boolean(file || alt.trim()));
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('');
  const [uploadError, setUploadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('all');
  const [status, setStatus] = useState('active');
  const [usageFilter, setUsageFilter] = useState('all');
  const [origin, setOrigin] = useState('all');
  const [purpose, setPurpose] = useState('all');
  const [selected, setSelected] = useState(null);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [usageVersion, setUsageVersion] = useState(0);
  const [remote, reload] = useRemote(`/media?limit=${pageSize}&offset=${offset}&q=${encodeURIComponent(search)}&kind=${kind}&status=${status}&usage=${usageFilter}&origin=${origin}&purpose=${purpose}`);
  const items = rows(remote.data);
  const changeFilter = (setter, value) => guard(() => { setter(value); setOffset(0); setSelected(null); });
  const paginate = (value) => guard(() => { setOffset(value); setSelected(null); });

  const send = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!file || busy) return;
    setBusy(true); setMessage('Uploading…'); setUploadError(false); setProgress(0);
    try { await uploadMedia(file, alt.trim(), setProgress); setMessage('Media uploaded.'); setFile(null); setAlt(''); formElement.reset(); await reload(); }
    catch (error) { setMessage(error.message); setUploadError(true); }
    finally { setBusy(false); }
  };
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Assets</p><h1>Media Library</h1><p>Browse and manage original MEP images and logos.</p></div>
    <details className="admin-panel admin-upload-disclosure"><summary className="admin-action-link">Upload media</summary><form className="admin-upload" onSubmit={send}><label htmlFor="media-file">Image file</label><input id="media-file" type="file" accept="image/*" required onChange={(event) => setFile(event.target.files?.[0] || null)} />
      <label htmlFor="media-alt">Alternative text</label><input id="media-alt" required value={alt} onChange={(event) => setAlt(event.target.value)} />
      <button type="submit" className="admin-primary" disabled={busy}>{busy ? `Uploading ${progress}%` : 'Upload image'}</button><Notice state={uploadError ? 'error' : busy ? 'pending' : 'success'}>{message}</Notice></form></details>

    {remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
    <div className="admin-workspace admin-media-workspace"><section className="admin-panel"><div className="admin-panel-heading"><h2>Images {remote.state === 'ready' && <small>{remote.meta?.total ?? items.length} available</small>}</h2></div><div className="admin-filterbar"><label>Search all media<input type="search" value={search} onChange={(event) => changeFilter(setSearch, event.target.value)} placeholder="Filename or alternative text" /></label><label>Type<select value={kind} onChange={(event) => changeFilter(setKind, event.target.value)}><option value="all">All types</option><option value="public_image">Content images</option><option value="public_logo">Logos</option><option value="decorative">Decorative</option></select></label><label>Source<select value={origin} onChange={(event) => changeFilter(setOrigin, event.target.value)}><option value="all">All sources</option><option value="uploaded">Uploaded</option><option value="bundled">Original bundled</option><option value="external">External</option></select></label><label>Purpose<select value={purpose} onChange={(event) => changeFilter(setPurpose, event.target.value)}><option value="all">All purposes</option><option value="content">Page and section images</option><option value="hero">Hero images</option><option value="project_gallery">Project and gallery</option><option value="background">Backgrounds and overlays</option><option value="branding">Branding</option><option value="system">System assets</option></select></label><label>Status<select value={status} onChange={(event) => changeFilter(setStatus, event.target.value)}><option value="active">Active</option><option value="archived">Archived</option><option value="all">All</option></select></label><label>Usage<select value={usageFilter} onChange={(event) => changeFilter(setUsageFilter, event.target.value)}><option value="all">All</option><option value="in_use">In use</option><option value="unused">Unused uploads</option></select></label></div>
      {remote.state === 'loading' && <AdminSkeleton layout="grid">Loading media…</AdminSkeleton>}
      {remote.state === 'ready' && (items.length ? <div className="admin-media-grid">{items.map((item) => <button type="button" key={item.id} onClick={() => { if (item.id !== selected) guard(() => setSelected(item.id)); }} className={`admin-media-card ${selected === item.id ? 'is-selected' : ''}`}>{item.url ? <img src={adminMediaUrl(item.url)} alt={item.alt || ''} loading="lazy" /> : <span className="admin-media-unavailable">Preview unavailable</span>}<strong>{item.originalFilename || item.alt || item.id}</strong><span>{item.width && item.height ? `${item.width} × ${item.height}` : 'Dimensions unavailable'} · {item.mime || 'Type unavailable'}</span><span>{item.origin === 'bundled' ? 'Original bundled' : item.origin === 'uploaded' ? 'Uploaded' : 'External'} · {item.purposes?.map(label).join(', ') || 'Unclassified'}{item.archived ? ' · Archived' : ''}</span><span>{item.usageSummary?.totalCount ? `${item.usageSummary.totalCount} references` : 'No references'}{item.bytes ? ` · ${(item.bytes / 1024).toFixed(0)} KB` : ''}</span></button>)}</div> : <p>No media matches these filters.</p>)}
      {remote.state === 'ready' && <div className="admin-pagination"><button type="button" disabled={offset === 0} onClick={() => paginate(offset - pageSize)}>Previous</button><span>{items.length ? offset + 1 : 0}–{offset + items.length} of {remote.meta?.total ?? items.length}</span><button type="button" disabled={offset + items.length >= (remote.meta?.total ?? items.length)} onClick={() => paginate(offset + pageSize)}>Next</button></div>}</section>
      <section className="admin-workspace-editor" aria-label="Media details">{selected ? <><RecordEditor key={`${selected}-${mediaVersion}`} endpoint={`/media/${selected}`} title="Media details" canPublish={false} editableFields={['alt', 'focalPoint']} embedded onSaved={() => { setUsageVersion((value) => value + 1); reload(); }} /><MediaManagement key={`${selected}-${usageVersion}`} mediaId={selected} onChanged={() => { setMediaVersion((value) => value + 1); reload(); }} /><p className="admin-muted">Replace an image association in its page or collection editor. Archiving retains the stored image and historical references.</p><Link to={`/media/${selected}`}>Open full media editor →</Link></> : <div className="admin-panel"><h2>Media details</h2><p>Select an image to preview, inspect its usage, and edit its metadata.</p></div>}</section></div>
  </>;
}

function MediaManagement({ mediaId, onChanged }) {
  const confirmAction = useConfirmAction();
  const notify = useAdminToast();
  const permissions = useContext(PermissionContext);
  const [media, reloadMedia] = useRemote(`/media/${mediaId}`);
  const [usage, reloadUsage] = useRemote(`/media/${mediaId}/usage`);
  const [notice, setNotice] = useState({ state: '', text: '' });
  const [busy, setBusy] = useState(false);
  const manage = async (restore) => {
    const verb = restore ? 'Restore' : 'Archive';
    confirmAction({ title: `${verb} ${media.data?.originalFilename || 'image'}?`, description: restore ? 'The retained image will return to the active media library.' : 'This unused upload will leave the active library. Its stored bytes and historical media ID remain protected.', confirmLabel: `${verb} image`, destructive: !restore, action: async () => {
      setBusy(true); setNotice({ state: 'pending', text: `${verb} in progress…` });
      try {
      if (!media.etag) throw new Error('The media ETag is unavailable. Reload before changing it.');
      const result = await adminRequest(`/media/${mediaId}${restore ? '/restore' : ''}`, { method: restore ? 'POST' : 'DELETE', etag: media.etag });
      const successMessage = mediaActionMessage(result, restore, media.data?.originalFilename || 'Image');
      await Promise.all([reloadMedia(), reloadUsage()]);
      notify?.(successMessage);
      onChanged?.();
      setNotice({ state: '', text: '' });
      } catch (error) { setNotice({ state: 'error', text: error.message, status: error.status }); throw error; }
      finally { setBusy(false); }
    } });
  };
  return <section className="admin-panel admin-media-usage"><h2>Where this image is used</h2>
    {usage.state === 'loading' && <AdminSkeleton>Checking image references…</AdminSkeleton>}
    {usage.state === 'error' && <Notice state="error" retry={reloadUsage}>{usage.error}</Notice>}
    {usage.state === 'ready' && <><p>{usage.data.count ? `${usage.data.count} draft or retained publication/revision references` : 'No draft or retained publication/revision references.'}</p>
      {usage.data.references.length > 0 && <ul>{usage.data.references.map((reference, index) => <li key={`${reference.location}-${index}`}><strong>{label(reference.scope)}</strong> · {reference.location}</li>)}</ul>}
      <p className="admin-muted">{usage.data.storagePolicy}</p></>}
    {media.state === 'ready' && media.data.purposes?.includes('system') && <p className="admin-muted">This asset also has a hardcoded system or CSS use. That use has no CMS replacement control; editable page image slots must be changed in their page or section editor.</p>}
    {usage.state === 'ready' && media.state === 'ready' && !media.data.archived && !usage.data.canArchive && <p className="admin-muted">{usage.data.count ? 'Archive is unavailable because this image is referenced by a draft, published release, or retained revision.' : media.data.provider === 'bundled' ? 'Original bundled assets are permanent and cannot be archived.' : 'This media record is not an eligible unused upload.'} Remove a page reference separately in its editor; historical images remain protected.</p>}
    {permissions.includes('staff.manage') && media.state === 'ready' && (media.data.archived
      ? <button type="button" disabled={busy} onClick={() => manage(true)}>Restore archived image</button>
      : <button type="button" disabled={busy || !usage.data?.canArchive} onClick={() => manage(false)}>Archive unused upload</button>)}
    <Notice state={notice.state} retry={notice.status === 409 ? () => { reloadMedia(); reloadUsage(); setNotice({ state: '', text: '' }); } : undefined} retryLabel="Reload media version">{notice.text}</Notice>
  </section>;
}

const siteSchema = editorSchema('/site');
const siteTabs = [
  ['general', 'General', ['brand']], ['navigation', 'Navigation', ['navigation']],
  ['social', 'Social links', ['social']], ['contact', 'Contact info', ['contact']],
];
function SiteWorkspace({ mode }) {
  const confirmAction = useConfirmAction();
  const [remote, reload] = useRemote('/site');
  const [draft, setDraft] = useState(null);
  const [tab, setTab] = useState('general');
  const [selection, setSelection] = useState(['company']);
  const [expanded, setExpanded] = useState(() => window.innerWidth <= 480 ? ['quickLinks'] : ['quickLinks', 'serviceLinks', 'social']);
  const [notice, setNotice] = useState({ state: '', message: '' });
  const [preview, setPreview] = useState(null);
  const [revisions, setRevisions] = useState(null);
  const permissions = useContext(PermissionContext);
  const current = draft || remote.data;
  const dirty = Boolean(remote.data && draft && Object.keys(editablePatch(remote.data, draft)).length);
  useUnsavedChanges(dirty);
  const change = (path, value) => setDraft((previous) => updatedObject(previous || current, path, value));
  const save = async () => {
    if (!dirty || notice.state === 'pending' || remote.state !== 'ready') return;
    setNotice({ state: 'pending', message: 'Saving site draft…' });
    try {
      if (!remote.etag) throw new Error('The server did not provide a site ETag. Reload before saving.');
      await adminRequest('/site', { method: 'PATCH', body: editablePatch(remote.data, draft), etag: remote.etag });
      setDraft(null); await reload(); setNotice({ state: 'success', message: 'Site draft saved.' });
    } catch (error) { setNotice({ state: 'error', message: error.message, status: error.status, fields: error.fields }); }
  };
  const publish = async () => {
    confirmAction({ title: 'Publish site changes?', description: 'The saved footer, navigation, and settings draft will become visible on the public website.', confirmLabel: 'Publish changes', action: async () => {
      setNotice({ state: 'pending', message: 'Publishing site changes…' });
      try {
      if (!remote.etag) throw new Error('The server did not provide a site ETag. Reload before publishing.');
      const result = await adminRequest('/site/publish', { method: 'POST', etag: remote.etag });
      await reload(); setNotice({ state: 'success', message: `Site changes published in release ${result.data?.releaseId || 'created by server'}.` });
      } catch (error) { setNotice({ state: 'error', message: error.message, status: error.status, fields: error.fields }); throw error; }
    } });
  };
  const restore = async (id) => {
    confirmAction({ title: 'Restore site revision?', description: `Revision ${id} will be copied to a new draft. Published content will stay unchanged until you publish.`, confirmLabel: 'Restore to draft', action: async () => {
      setNotice({ state: 'pending', message: 'Restoring revision…' });
      try {
      if (!remote.etag) throw new Error('The server did not provide a site ETag. Reload before restoring.');
      await adminRequest(`/site/restore/${pathPart(id)}`, { method: 'POST', etag: remote.etag });
      await reload(); setDraft(null); setNotice({ state: 'success', message: 'Revision restored to a new draft. Publish separately when ready.' });
      } catch (error) { setNotice({ state: 'error', message: error.message, status: error.status, fields: error.fields }); throw error; }
    } });
  };
  const listPath = (group) => group === 'social' ? ['social'] : ['footer', group];
  const list = (group) => group === 'social' ? current?.social || [] : current?.footer?.[group] || [];
  const setList = (group, items) => change(listPath(group), items.map((item, index) => ({ ...item, order: index })));
  const add = (group) => {
    const item = group === 'social' ? { id: crypto.randomUUID(), order: list(group).length, label: '', url: '', icon: null, enabled: true }
      : { id: crypto.randomUUID(), order: list(group).length, label: '', path: '', enabled: true };
    setList(group, [...list(group), item]); setSelection([group, item.id]); setExpanded((old) => [...new Set([...old, group])]);
  };
  const move = (group, index, direction) => {
    const items = [...list(group)]; [items[index], items[index + direction]] = [items[index + direction], items[index]]; setList(group, items);
  };
  const remove = (group, id) => {
    const item = list(group).find((row) => row.id === id);
    confirmAction({ title: `Remove ${item?.label || 'draft link'}?`, description: 'This removes the link only from the site draft. Save and publish separately to update the public website.', confirmLabel: 'Remove link', destructive: true, action: async () => { setList(group, list(group).filter((row) => row.id !== id)); setSelection([group]); } });
  };
  const groups = [['company', 'Company'], ['quickLinks', 'Quick links'], ['serviceLinks', 'Service links'], ['social', 'Social links'], ['contact', 'Contact']];
  const footerFields = siteSchema.footer.fields;
  const selectedGroup = selection[0];
  const selectedItem = selection[1] && list(selectedGroup).find((item) => item.id === selection[1]);
  const groupSchema = selectedGroup === 'company' ? { footer: { kind: 'object', label: 'Company', fields: Object.fromEntries(['displayNameLines', 'description', 'companyHeading', 'copyrightTemplate'].map((key) => [key, footerFields[key]])) } }
    : selectedGroup === 'contact' ? { contact: siteSchema.contact }
      : selectedGroup === 'social' ? { social: siteSchema.social }
        : { footer: { kind: 'object', label: label(selectedGroup), fields: Object.fromEntries([selectedGroup === 'quickLinks' ? 'quickLinksHeading' : 'serviceLinksHeading'].map((key) => [key, footerFields[key]])) } };
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Website configuration</p><h1>{mode === 'footer' ? 'Footer Management' : 'Settings / Website Configuration'}</h1><p>{mode === 'footer' ? 'Organize and manage supported footer content using the site draft.' : 'Configure site identity, navigation, social links, and contact information.'}</p></div>
    <div className="admin-toolbar admin-workflow-actions"><button type="button" disabled={dirty || remote.state !== 'ready'} onClick={async () => { try { const result = await adminRequest('/site/preview'); setPreview(result.data); } catch (error) { setNotice({ state: 'error', message: error.message, fields: error.fields }); } }}>Preview {mode === 'footer' ? 'footer' : 'site'}</button><button type="button" disabled={remote.state !== 'ready'} onClick={async () => { try { const result = await adminRequest('/site/revisions'); setRevisions(rows(result.data)); } catch (error) { setNotice({ state: 'error', message: error.message }); } }}>History</button><span className="admin-toolbar-spacer" /><button type="button" className="admin-primary" disabled={!dirty || notice.state === 'pending'} onClick={save}>Save draft</button>{permissions.includes('content.publish') && <button type="button" className="admin-primary" disabled={dirty || remote.state !== 'ready' || notice.state === 'pending'} onClick={publish}>Publish changes</button>}</div>
    <Notice state={notice.state} retry={notice.status === 409 ? () => { setDraft(null); reload(); } : undefined} retryLabel="Discard edits and reload">{notice.message}{notice.fields && <ul>{Object.entries(notice.fields).map(([key, value]) => <li key={key}>{label(key)}: {Array.isArray(value) ? value.join(' ') : String(value)}</li>)}</ul>}</Notice>
    {remote.state === 'loading' && <AdminSkeleton>Loading site draft…</AdminSkeleton>}{remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
    {current && mode === 'settings' && <><div className="admin-toolbar admin-tabs">{siteTabs.map(([key, title]) => <button type="button" key={key} className={tab === key ? 'is-selected' : ''} onClick={() => setTab(key)}>{title}</button>)}<button type="button" className={tab === 'seo' ? 'is-selected' : ''} onClick={() => setTab('seo')}>SEO / Meta</button><Link to="/footer">Footer management →</Link></div>
      <div className="admin-settings-grid" inert={notice.state === 'pending'}>{tab === 'seo' ? <div className="admin-panel"><h2>Page metadata</h2><p>The site API has no global SEO fields. Edit each page title and meta description in Pages Management.</p><Link to="/pages">Manage page metadata →</Link></div> : <div className="admin-panel admin-editor"><h2>{siteTabs.find(([key]) => key === tab)?.[1]}</h2><TypedFields schema={Object.fromEntries(siteTabs.find(([key]) => key === tab)[2].map((key) => [key, siteSchema[key]]))} value={current} onChange={change} errors={notice.fields || {}} /></div>}</div></>}
    {current && mode === 'footer' && <div className="admin-workspace admin-footer-workspace" inert={notice.state === 'pending'}><section className="admin-panel admin-tree-panel"><h2>Footer — page tree</h2><ul className="admin-tree">{groups.map(([group, title]) => <li key={group}><div className={`admin-tree-row ${selectedGroup === group && !selection[1] ? 'is-selected' : ''}`}>{['quickLinks', 'serviceLinks', 'social'].includes(group) && <button type="button" className="admin-tree-toggle" aria-label={`${expanded.includes(group) ? 'Collapse' : 'Expand'} ${title}`} aria-expanded={expanded.includes(group)} onClick={() => setExpanded((old) => old.includes(group) ? old.filter((item) => item !== group) : [...old, group])}>{expanded.includes(group) ? '⌄' : '›'}</button>}<button type="button" className="admin-tree-select" onClick={() => setSelection([group])}>▣ {title}</button>{['quickLinks', 'serviceLinks', 'social'].includes(group) && <button type="button" aria-label={`Add ${title} link`} onClick={() => add(group)}>＋</button>}</div>
        {expanded.includes(group) && ['quickLinks', 'serviceLinks', 'social'].includes(group) && <ul>{list(group).map((item, index) => <li key={item.id}><div className={`admin-tree-row admin-tree-nested ${selectedGroup === group && selection[1] === item.id ? 'is-selected' : ''}`}><button type="button" className="admin-tree-select" onClick={() => setSelection([group, item.id])}>⌁ {item.label || 'Untitled link'}</button><span className={`admin-status ${item.enabled ? '' : 'is-inactive'}`}>{item.enabled ? 'Visible' : 'Hidden'}</span><button type="button" aria-label={`Move ${item.label || 'link'} up`} disabled={index === 0} onClick={() => move(group, index, -1)}>↑</button><button type="button" aria-label={`Move ${item.label || 'link'} down`} disabled={index === list(group).length - 1} onClick={() => move(group, index, 1)}>↓</button><button type="button" aria-label={`Remove ${item.label || 'link'}`} onClick={() => remove(group, item.id)}>×</button></div></li>)}</ul>}</li>)}</ul></section>
      <section className="admin-panel admin-editor admin-detail-panel"><h2>{selectedItem ? `Edit ${selectedItem.label || 'link'}` : `Edit ${groups.find(([key]) => key === selectedGroup)?.[1]}`}</h2>{selectedItem ? <TypedFields schema={{ item: selectedGroup === 'social' ? siteSchema.social.item : footerFields[selectedGroup].item }} value={{ item: selectedItem }} onChange={(path, value) => change([...listPath(selectedGroup), list(selectedGroup).findIndex((item) => item.id === selectedItem.id), ...path.slice(1)], value)} errors={notice.fields || {}} /> : <TypedFields schema={groupSchema} value={current} onChange={change} errors={notice.fields || {}} />}<p className="admin-muted">Save the site draft, preview it, then publish the complete site changes.</p></section></div>}
    {preview && <section className="admin-panel"><h2>Private draft preview</h2><DraftPreview data={preview} /><button type="button" onClick={() => setPreview(null)}>Close preview</button></section>}
    {revisions && <section className="admin-panel"><h2>Site revisions</h2>{revisions.length ? <ul>{revisions.map((revision) => <li key={revision.id}>{revision.createdAt || revision.id} <button type="button" disabled={dirty || notice.state === 'pending'} onClick={() => restore(revision.id)}>Restore to draft</button></li>)}</ul> : <p>No site revisions are available.</p>}</section>}
  </>;
}

function SubmissionList({ kind }) {
  const [remote, reload] = useRemote(`/submissions/${kind}`);
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Inbox</p><h1>{kind === 'contact' ? 'Contact messages' : 'Career submissions'}</h1></div>
    {remote.state === 'loading' && <AdminSkeleton layout="list">Loading submissions…</AdminSkeleton>}
    {remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
    {remote.state === 'ready' && (rows(remote.data).length ? <div className="admin-card-grid">{rows(remote.data).map((item) => <Link key={item.id} className="admin-list-card" to={`/submissions/${kind}/${item.id}`}><strong>{item.firstName} {item.lastName}</strong><span>{item.status || 'Received'} · {item.createdAt || ''} →</span></Link>)}</div> : <div className="admin-panel">No submissions are available.</div>)}
  </>;
}

function SubmissionDetail() {
  const { kind, id } = useParams();
  const [remote, reload] = useRemote(`/submissions/${kind}/${id}`);
  const [status, setStatus] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useUnsavedChanges(Boolean(status && status !== remote.data?.status));
  if (remote.state === 'loading') return <AdminSkeleton>Loading submission…</AdminSkeleton>;
  if (remote.state === 'error') return <Notice state="error" retry={reload}>{remote.error}</Notice>;
  const item = remote.data || {};
  const fields = Object.entries(item).filter(([key]) => !['id', 'status', 'resumeObjectKey', 'privateObjectKey'].includes(key));
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Private submission</p><h1>{kind === 'contact' ? 'Contact message' : 'Career submission'}</h1><p>{item.createdAt || ''}</p></div>
    <section className="admin-panel"><dl className="admin-details">{fields.map(([key, value]) => <React.Fragment key={key}><dt>{label(key)}</dt><dd>{typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')}</dd></React.Fragment>)}</dl>
      <div className="admin-toolbar"><label htmlFor="submission-status">Review status</label><select id="submission-status" disabled={busy} value={status || item.status || 'received'} onChange={(event) => setStatus(event.target.value)}><option value="received">Received</option><option value="reviewed">Reviewed</option><option value="closed">Closed</option></select>
        <button type="button" disabled={busy || !status || status === item.status} onClick={async () => { if (busy) return; setBusy(true); setMessage('Saving status…'); try { await adminRequest(`/submissions/${kind}/${id}`, { method: 'PATCH', body: { status: status || item.status } }); setStatus(''); setMessage('Status updated.'); await reload(); } catch (error) { setMessage(error.message); } finally { setBusy(false); } }}>Save status</button>
        {kind === 'careers' && item.scanStatus === 'clean' && <button type="button" onClick={async () => { try { const result = await adminRequest(`/submissions/careers/${id}/download`, { method: 'POST' }); if (result.data?.url) window.open(result.data.url, '_blank', 'noopener,noreferrer'); } catch (error) { setMessage(error.message); } }}>Download clean resume</button>}
      </div><p role="status">{message}</p></section>
  </>;
}

function AuditHistory() {
  const pageSize = 10;
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState('');
  const [module, setModule] = useState('all');
  const [selected, setSelected] = useState(null);
  const detailRef = useRef(null);
  const [remote, reload] = useRemote(`/audit-events?limit=${pageSize}&offset=${offset}`);
  const events = rows(remote.data);
  const modules = [...new Set(events.map((event) => event.targetType).filter(Boolean))];
  const filtered = events.filter((event) => (module === 'all' || event.targetType === module) && `${event.action} ${event.targetType} ${event.targetKey} ${event.actorId}`.toLowerCase().includes(query.toLowerCase()));
  const selectEvent = (event) => {
    setSelected(event);
    if (window.innerWidth <= 700) requestAnimationFrame(() => detailRef.current?.focus());
  };
  const dateText = (value) => value ? new Date(value).toLocaleString() : '—';
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Accountability</p><h1>Activity Logs</h1><p>Real administrative activity returned for your role.</p></div>
    {remote.state === 'loading' && <AdminSkeleton layout="list">Loading audit events…</AdminSkeleton>}
    {remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
    {remote.state === 'ready' && <><div className="admin-filterbar admin-panel"><label>Search this page<input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setSelected(null); }} placeholder="Action, target, or actor ID" /></label><label>Module on this page<select value={module} onChange={(event) => { setModule(event.target.value); setSelected(null); }}><option value="all">All modules</option>{modules.map((item) => <option key={item} value={item}>{label(item)}</option>)}</select></label></div>
      <div className="admin-workspace admin-audit-workspace"><section className="admin-panel admin-audit-list"><h2>Activity logs</h2>{filtered.length ? <><div className="admin-table-wrap admin-audit-table-wrap"><table className="admin-table admin-audit-table"><thead><tr><th scope="col">Time</th><th scope="col">Actor ID</th><th scope="col">Action</th><th scope="col">Module</th><th scope="col">Target</th></tr></thead><tbody>{filtered.map((event, index) => <tr key={event.id || index} className={selected?.id === event.id ? 'is-selected' : ''}><td><button type="button" className="admin-row-select" data-audit-id={event.id} onClick={() => selectEvent(event)} aria-label={`View details for ${label(event.action || 'activity')} at ${dateText(event.createdAt)}`}><time dateTime={event.createdAt || undefined}>{dateText(event.createdAt)}</time></button></td><td>{event.actorId || '—'}</td><td>{label(event.action || 'Activity')}</td><td>{label(event.targetType || '—')}</td><td className="admin-audit-target">{event.targetKey || '—'}</td></tr>)}</tbody></table></div>
        <ul className="admin-audit-cards">{filtered.map((event, index) => <li key={event.id || index}><button type="button" className="admin-audit-card" data-audit-id={event.id} aria-pressed={selected?.id === event.id} onClick={() => selectEvent(event)}><span className="admin-audit-card-top"><strong>{label(event.action || 'Activity')}</strong><time dateTime={event.createdAt || undefined}>{dateText(event.createdAt)}</time></span><span><b>Module</b> {label(event.targetType || '—')}</span><span><b>Actor ID</b> {event.actorId || '—'}</span><span className="admin-audit-target"><b>Target</b> {event.targetKey || '—'}</span></button></li>)}</ul></> : <p>{events.length ? 'No logs on this page match the filters.' : 'No audit events are available.'}</p>}
      <div className="admin-pagination"><button type="button" disabled={offset === 0} onClick={() => { setOffset((value) => value - pageSize); setSelected(null); }}>Previous</button><span>{events.length ? offset + 1 : 0}–{offset + events.length} of {remote.meta?.total ?? events.length}</span><button type="button" disabled={offset + events.length >= (remote.meta?.total ?? events.length)} onClick={() => { setOffset((value) => value + pageSize); setSelected(null); }}>Next</button></div></section>
      <aside ref={detailRef} tabIndex="-1" className="admin-panel admin-detail-panel admin-audit-detail"><h2>Log details</h2>{selected ? <dl className="admin-details"><dt>Time</dt><dd>{dateText(selected.createdAt)}</dd><dt>Actor ID</dt><dd>{selected.actorId || '—'}</dd><dt>Action</dt><dd>{selected.action}</dd><dt>Module</dt><dd>{selected.targetType}</dd><dt>Target</dt><dd>{selected.targetKey}</dd><dt>Details</dt><dd><pre>{JSON.stringify(selected.metadata || {}, null, 2)}</pre></dd></dl> : <p>Select a log row to inspect its details.</p>}</aside></div></>}
  </>;
}

function StaffDirectory() {
  const guard = useGuardedSelection();
  const pageSize = 10;
  const [offset, setOffset] = useState(0);
  const [tab, setTab] = useState('users');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const detailRef = useRef(null);
  const [creating, setCreating] = useState(false);
  const [staff, reload] = useRemote(`/staff?limit=${pageSize}&offset=${offset}`);
  const [roles, reloadRoles] = useRemote('/roles');
  const [form, setForm] = useState({ login: '', displayName: '', email: '', roles: [] });
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState(false);
  const roleItems = rows(roles.data);
  const [submitting, setSubmitting] = useState(false);
  const create = async (event) => {
    event.preventDefault(); if (submitting) return; setSubmitting(true); setMessage('Creating staff account…'); setMessageError(false);
    try { await adminRequest('/staff', { method: 'POST', body: form }); await reload(); setForm({ login: '', displayName: '', email: '', roles: [] }); setMessage('Inactive staff account created. Invitation delivery is unavailable in this backend.'); setCreating(false); }
    catch (error) { setMessage(error.message); setMessageError(true); }
    finally { setSubmitting(false); }
  };
  const people = rows(staff.data);
  const filtered = people.filter((person) => `${person.displayName} ${person.login} ${person.email} ${(person.roles || []).join(' ')}`.toLowerCase().includes(query.toLowerCase()));
  useUnsavedChanges(creating && Boolean(form.login || form.displayName || form.email || form.roles.length));
  const selectStaff = (id) => {
    setSelected(id);
    if (window.innerWidth <= 700) requestAnimationFrame(() => detailRef.current?.focus());
  };
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Access</p><h1>Users & Roles</h1><p>Manage staff accounts, roles, and access permissions.</p></div>
    <div className="admin-toolbar admin-tabs"><button type="button" className={tab === 'users' ? 'is-selected' : ''} onClick={() => setTab('users')}>Users</button><button type="button" className={tab === 'roles' ? 'is-selected' : ''} onClick={() => { if (tab !== 'roles') guard(() => setTab('roles')); }}>Roles</button><button type="button" className={tab === 'permissions' ? 'is-selected' : ''} onClick={() => { if (tab !== 'permissions') guard(() => setTab('permissions')); }}>Permissions</button><span className="admin-toolbar-spacer" /><button type="button" className="admin-primary" onClick={() => { setTab('users'); setCreating((value) => !value); }}>Create inactive account</button></div>
    <Notice state={messageError ? 'error' : 'success'}>{message}</Notice><p className="admin-muted">New accounts have unusable passwords. Invitation delivery is unavailable; enabling an account alone does not grant login.</p>
    {creating && <form className="admin-panel admin-staff-form" onSubmit={create}><h2>Add staff account</h2>
      <label htmlFor="staff-login">Login</label><input id="staff-login" required value={form.login} onChange={(event) => setForm((old) => ({ ...old, login: event.target.value }))} />
      <label htmlFor="staff-name">Display name</label><input id="staff-name" required value={form.displayName} onChange={(event) => setForm((old) => ({ ...old, displayName: event.target.value }))} />
      <label htmlFor="staff-email">Email</label><input id="staff-email" type="email" required value={form.email} onChange={(event) => setForm((old) => ({ ...old, email: event.target.value }))} />
      <fieldset><legend>Roles</legend>{roleItems.map((role) => { const key = role.key || role.name; return <label className="admin-check" key={key}><input type="checkbox" checked={form.roles.includes(key)} onChange={(event) => setForm((old) => ({ ...old, roles: event.target.checked ? [...old.roles, key] : old.roles.filter((item) => item !== key) }))} />{role.displayName || label(key)}</label>; })}</fieldset>
      <button type="submit" className="admin-primary" disabled={submitting || !roleItems.length}>Create inactive account</button><button type="button" onClick={() => setCreating(false)}>Cancel</button></form>}
    {staff.state === 'loading' && !staff.data && <AdminSkeleton layout="list">Loading staff…</AdminSkeleton>}
    {staff.state === 'error' && <Notice state="error" retry={reload}>{staff.error}</Notice>}
    {(tab !== 'users' || creating) && roles.state === 'loading' && <AdminSkeleton layout="list">Loading roles…</AdminSkeleton>}
    {(tab !== 'users' || creating) && roles.state === 'error' && <Notice state="error" retry={reloadRoles}>{roles.error}</Notice>}
    {tab === 'roles' && roles.state === 'ready' && !roleItems.length && <p>No roles are available.</p>}
    {tab === 'roles' && roles.state === 'ready' && <div className="admin-card-grid">{roleItems.map((role) => <section className="admin-panel" key={role.name}><h2>{label(role.name)}</h2><p>{(role.permissions || []).length} permissions</p><ul>{(role.permissions || []).map((permission) => <li key={permission}>{permission}</li>)}</ul></section>)}</div>}
    {tab === 'permissions' && roles.state === 'ready' && <div className="admin-panel"><h2>Role permissions</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Permission</th>{roleItems.map((role) => <th key={role.name}>{label(role.name)}</th>)}</tr></thead><tbody>{[...new Set(roleItems.flatMap((role) => role.permissions || []))].sort().map((permission) => <tr key={permission}><th>{permission}</th>{roleItems.map((role) => <td key={role.name}>{role.permissions.includes(permission) ? '✓' : '—'}</td>)}</tr>)}</tbody></table></div></div>}
    {tab === 'users' && (staff.state === 'ready' || (staff.state === 'loading' && staff.data)) && <div className="admin-workspace admin-staff-workspace"><section className="admin-panel"><div className="admin-stats admin-staff-stats"><div className="admin-stat"><span>Total users</span><strong>{staff.meta?.total ?? people.length}</strong></div><div className="admin-stat"><span>Active on this page</span><strong>{people.filter((person) => person.isActive).length}</strong></div><div className="admin-stat"><span>Inactive on this page</span><strong>{people.filter((person) => !person.isActive).length}</strong></div></div><label className="admin-search-label">Search loaded users<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, email, login, or role" /></label>
      {filtered.length ? <><div className="admin-table-wrap admin-staff-table-wrap"><table className="admin-table"><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filtered.map((person) => <tr key={person.id}><td><strong>{person.displayName}</strong><small>{identifier(person.email || person.login)}</small></td><td>{(person.roles || []).map(label).join(', ')}</td><td><span className={`admin-status ${person.isActive ? '' : 'is-inactive'}`}>{person.isActive ? 'Active' : 'Inactive'}</span></td><td><button type="button" onClick={() => { if (selected !== person.id) guard(() => selectStaff(person.id)); }}>Edit</button> <Link to={`/staff/${person.id}`}>Open</Link></td></tr>)}</tbody></table></div>
        <ul className="admin-staff-cards">{filtered.map((person) => <li className="admin-staff-card" key={person.id} data-staff-id={person.id}>
          <div className="admin-staff-card-heading"><strong>{person.displayName || person.login}</strong><span className={`admin-status ${person.isActive ? '' : 'is-inactive'}`}>{person.isActive ? 'Active' : 'Inactive'}</span></div>
          <dl><dt>Login</dt><dd className="admin-staff-identifier" tabIndex="0">{identifier(person.login)}</dd><dt>Email</dt><dd className="admin-staff-identifier" tabIndex="0">{identifier(person.email || '—')}</dd><dt>Roles</dt><dd className="admin-staff-roles">{(person.roles || []).length ? person.roles.map((role) => <span key={role}>{label(role)}</span>) : 'No roles'}</dd></dl>
          <div className="admin-staff-card-actions"><button type="button" onClick={() => { if (selected !== person.id) guard(() => selectStaff(person.id)); }}>Edit</button><Link to={`/staff/${person.id}`}>Open profile</Link></div>
        </li>)}</ul></> : <p>{people.length ? 'No loaded users match.' : 'No staff accounts are available.'}</p>}
      <div className="admin-pagination"><button type="button" disabled={offset === 0} onClick={() => guard(() => { setOffset((value) => value - pageSize); setSelected(null); })}>Previous</button><span>{people.length ? offset + 1 : 0}–{offset + people.length} of {staff.meta?.total ?? people.length}</span><button type="button" disabled={offset + people.length >= (staff.meta?.total ?? people.length)} onClick={() => guard(() => { setOffset((value) => value + pageSize); setSelected(null); })}>Next</button></div></section>{selected && <aside ref={detailRef} tabIndex="-1" className="admin-panel admin-detail-panel"><StaffDetail key={selected} staffId={selected} embedded onSaved={reload} /></aside>}</div>}
  </>;
}

function StaffDetail({ staffId, embedded = false, onSaved }) {
  const { id: routeId } = useParams();
  const id = staffId || routeId;
  const [remote, reload] = useRemote(`/staff/${id}`);
  const [roles, reloadRoles] = useRemote('/roles');
  const [selected, setSelected] = useState(null);
  const [profile, setProfile] = useState(null);
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState(false);
  const [busy, setBusy] = useState(false);
  useUnsavedChanges(Boolean(profile || selected));
  if (remote.state === 'loading') return <AdminSkeleton>Loading staff account…</AdminSkeleton>;
  if (remote.state === 'error') return <Notice state="error" retry={reload}>{remote.error}</Notice>;
  const person = remote.data || {};
  const currentRoles = selected || person.roles || [];
  const currentProfile = profile || { displayName: person.displayName, email: person.email, isActive: person.isActive };
  const setField = (key, value) => setProfile({ ...currentProfile, [key]: value });
  return <>{embedded ? <h2>{person.displayName || person.login}</h2> : <div className="admin-page-heading"><p className="admin-eyebrow">Staff account</p><h1>{person.displayName || person.login}</h1><p>{person.isActive ? 'Active' : 'Inactive'}</p></div>}
    <section className={embedded ? 'admin-staff-detail' : 'admin-panel admin-staff-detail'}><label>Display name<input disabled={busy} value={currentProfile.displayName || ''} onChange={(event) => setField('displayName', event.target.value)} /></label><label>Email<input disabled={busy} type="email" value={currentProfile.email || ''} onChange={(event) => setField('email', event.target.value)} /></label><label className="admin-check"><input disabled={busy} type="checkbox" checked={currentProfile.isActive || false} onChange={(event) => setField('isActive', event.target.checked)} />Active account</label><button type="button" disabled={!profile || busy} onClick={async () => { if (busy) return; setBusy(true); setMessageError(false); setMessage('Saving profile…'); try { const patch = Object.fromEntries(Object.entries(currentProfile).filter(([key, value]) => value !== person[key])); if (!Object.keys(patch).length) return; await adminRequest(`/staff/${id}`, { method: 'PATCH', body: patch }); setProfile(null); await reload(); await onSaved?.(); setMessageError(false); setMessage('Staff profile updated.'); } catch (error) { setMessageError(true); setMessage(`${error.message}${error.fields ? ` ${Object.entries(error.fields).map(([key, value]) => `${label(key)}: ${Array.isArray(value) ? value.join(' ') : value}`).join(' ')}` : ''}`); } finally { setBusy(false); } }}>Save profile</button>
      <fieldset disabled={busy}><legend>Assigned roles</legend>{roles.state === 'loading' && <AdminSkeleton>Loading roles…</AdminSkeleton>}{roles.state === 'error' && <Notice state="error" retry={reloadRoles}>{roles.error}</Notice>}{rows(roles.data).map((role) => { const key = role.key || role.name; return <label className="admin-check" key={key}><input type="checkbox" checked={currentRoles.includes(key)} onChange={(event) => setSelected(event.target.checked ? [...currentRoles, key] : currentRoles.filter((item) => item !== key))} />{role.displayName || label(key)}</label>; })}</fieldset>
      <div className="admin-toolbar"><button type="button" disabled={!selected || busy || roles.state !== 'ready'} onClick={async () => { if (busy) return; setBusy(true); setMessageError(false); setMessage('Saving roles…'); try { await adminRequest(`/staff/${id}/roles`, { method: 'PUT', body: { roles: currentRoles } }); setSelected(null); await reload(); await onSaved?.(); setMessageError(false); setMessage('Roles updated.'); } catch (error) { setMessageError(true); setMessage(error.message); } finally { setBusy(false); } }}>Save roles</button></div><Notice state={messageError ? 'error' : 'success'}>{message}</Notice>
    </section>
  </>;
}

function RecordRoute({ resource }) {
  const { id } = useParams();
  const endpoint = `/${resource}/${pathPart(id)}`;
  const collection = ['hero-slides', 'partners', 'industries', 'testimonials'].includes(resource);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [usageVersion, setUsageVersion] = useState(0);
  return <><RecordEditor key={`${endpoint}-${mediaVersion}`} endpoint={endpoint} title={`${label(resource)} · ${id}`} publishEndpoint={collection ? `/${resource}` : endpoint} canPublish={resource !== 'media'} editableFields={resource === 'media' ? ['alt', 'focalPoint'] : undefined} canDelete={resource !== 'media'} onSaved={resource === 'media' ? () => setUsageVersion((value) => value + 1) : undefined} />
    {resource === 'media' && <MediaManagement key={`${id}-${usageVersion}`} mediaId={id} onChanged={() => setMediaVersion((value) => value + 1)} />}</>;
}

function Permission({ allowed, children }) {
  return allowed ? children : <div className="admin-panel" role="alert"><h1>Access denied</h1><p>Your account does not have permission to open this area.</p></div>;
}

function AdminRoutes({ permissions }) {
  const canEdit = permissions.includes('content.edit');
  const { pathname } = useLocation();
  const canReview = permissions.includes('submissions.review');
  const canManage = permissions.includes('staff.manage');
  return <PermissionContext.Provider value={permissions}><Routes key={pathname}>
    <Route path="/" element={<Overview />} />
    <Route path="/pages" element={<Permission allowed={canEdit}><PageDirectory /></Permission>} />
    <Route path="/sections" element={<Permission allowed={canEdit}><SectionDirectory /></Permission>} />
    <Route path="/pages/:pageKey" element={<Permission allowed={canEdit}><PageEditor /></Permission>} />
    <Route path="/pages/:pageKey/sections/:sectionKey" element={<Permission allowed={canEdit}><SectionRoute /></Permission>} />
    {collections.map(([resource, title]) => <React.Fragment key={resource}>
      <Route path={`/${resource}`} element={<Permission allowed={canEdit}>{resource === 'media' ? <MediaLibrary /> : <ResourceList resource={resource} title={title} />}</Permission>} />
      {resource !== 'media' && <Route path={`/${resource}/new`} element={<Permission allowed={canEdit}><ResourceCreate resource={resource} title={title} /></Permission>} />}
      <Route path={`/${resource}/:id`} element={<Permission allowed={canEdit}><RecordRoute resource={resource} /></Permission>} />
    </React.Fragment>)}
    <Route path="/site" element={<Permission allowed={canEdit}><SiteWorkspace mode="settings" /></Permission>} />
    <Route path="/footer" element={<Permission allowed={canEdit}><SiteWorkspace mode="footer" /></Permission>} />
    <Route path="/submissions/:kind" element={<Permission allowed={canReview}><SubmissionRoute /></Permission>} />
    <Route path="/submissions/:kind/:id" element={<Permission allowed={canReview}><SubmissionDetail /></Permission>} />
    <Route path="/audit-events" element={<Permission allowed={hasPermission(permissions, ['audit.read', 'audit.content.read'])}><AuditHistory /></Permission>} />
    <Route path="/staff" element={<Permission allowed={canManage}><StaffDirectory /></Permission>} />
    <Route path="/staff/:id" element={<Permission allowed={canManage}><StaffDetail /></Permission>} />
    <Route path="*" element={<div className="admin-panel"><h1>Page not found</h1><Link to="/">Return to overview</Link></div>} />
  </Routes></PermissionContext.Provider>;
}

function SectionRoute() {
  const { pageKey, sectionKey } = useParams();
  const endpoint = `/pages/${pageKey}/sections/${sectionKey}`;
  return <RecordEditor key={endpoint} endpoint={endpoint} publishEndpoint={`/pages/${pageKey}`} title={`${label(pageKey)} · ${label(sectionKey)}`} />;
}

function SubmissionRoute() {
  const { kind } = useParams();
  return ['contact', 'careers'].includes(kind) ? <SubmissionList key={kind} kind={kind} /> : <Navigate to="/" replace />;
}

export default function AdminApp() {
  const [auth, setAuth] = useState({ state: 'loading', user: null, permissions: [], error: '' });
  const navigate = useNavigate();
  const location = useLocation();
  const sessionExpired = useCallback(() => {
    setAuth({ state: 'anonymous', user: null, permissions: [], error: '' });
    const next = location.pathname.startsWith('/login') ? '/' : location.pathname;
    navigate(`/login?next=${encodeURIComponent(next)}`, { replace: true });
  }, [location.pathname, navigate]);
  const refresh = useCallback(async () => {
    try {
      const session = await bootstrapSession();
      if (!session?.authenticated) { setAuth({ state: 'anonymous', user: null, permissions: [], error: '' }); return; }
      const profile = await adminRequest('/me');
      setAuth({ state: 'authenticated', user: profile.data, permissions: profile.data?.permissions || [], error: '' });
    } catch (error) { setAuth({ state: 'error', user: null, permissions: [], error: error.message }); }
  }, []);
  useEffect(() => { setSessionExpiredHandler(sessionExpired); return () => setSessionExpiredHandler(() => {}); }, [sessionExpired]);
  useEffect(() => { Promise.resolve().then(refresh); }, [refresh]);
  const onLogin = async () => {
    const profile = await adminRequest('/me');
    setAuth({ state: 'authenticated', user: profile.data, permissions: profile.data?.permissions || [], error: '' });
    const next = new URLSearchParams(location.search).get('next');
    navigate(next?.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true });
  };
  const onLogout = async () => {
    try {
      await logout();
      setAuth({ state: 'anonymous', user: null, permissions: [], error: '' });
      navigate('/login', { replace: true });
    } catch (error) { setAuth((old) => ({ ...old, error: error.message })); }
  };
  if (auth.state === 'loading') return <main className="admin-login-page"><AdminSkeleton>Checking your session…</AdminSkeleton></main>;
  if (auth.state === 'error') return <main className="admin-login-page"><Notice state="error" retry={refresh}>{auth.error}</Notice></main>;
  if (auth.state === 'anonymous') return <LoginScreen onLogin={onLogin} />;
  return <AdminFeedbackProvider><DraftGuard><AdminShell user={auth.user} permissions={auth.permissions} onLogout={onLogout}><Notice state="error">{auth.error}</Notice><AdminRoutes permissions={auth.permissions} /></AdminShell></DraftGuard></AdminFeedbackProvider>;
}
