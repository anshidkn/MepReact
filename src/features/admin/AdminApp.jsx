import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import logo from '../../assets/variants/amemcogray-156.webp';
import { adminRequest, bootstrapSession, login, logout, setSessionExpiredHandler, uploadMedia } from './api/client';
import './admin.css';

const pageKeys = ['home', 'about', 'services', 'projects', 'careers', 'contact', 'service_detail', 'project_detail'];
const collections = [
  ['hero-slides', 'Hero slides'], ['partners', 'Partners'], ['industries', 'Industries'],
  ['testimonials', 'Testimonials'], ['services', 'Services'], ['projects', 'Projects'], ['media', 'Media'],
];
const navItems = [
  ['/', 'Overview'], ['/pages', 'Pages', 'content.edit'], ['/hero-slides', 'Homepage hero', 'content.edit'],
  ['/services', 'Services', 'content.edit'], ['/projects', 'Projects', 'content.edit'],
  ['/media', 'Media library', 'content.edit'], ['/partners', 'Partners', 'content.edit'],
  ['/industries', 'Industries', 'content.edit'], ['/testimonials', 'Testimonials', 'content.edit'],
  ['/site', 'Site & footer', 'content.edit'], ['/submissions/contact', 'Contact messages', 'submissions.review'],
  ['/submissions/careers', 'Career submissions', 'submissions.review'],
  ['/audit-events', 'Audit history', 'content.publish'], ['/staff', 'Staff & roles', 'staff.manage'],
];
const label = (value) => String(value).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
const PermissionContext = createContext([]);
const pathPart = (value) => encodeURIComponent(value);
const rows = (value) => Array.isArray(value) ? value : value?.results || value?.items || [];

function Notice({ state, children, retry }) {
  if (!children) return null;
  return <div className={`admin-notice admin-notice-${state}`} role={state === 'error' ? 'alert' : 'status'}>{children}{retry && <button type="button" onClick={retry}>Retry</button>}</div>;
}

function useRemote(path) {
  const [remote, setRemote] = useState({ state: 'loading', data: null, etag: null, error: '' });
  const load = useCallback(async () => {
    setRemote((previous) => ({ ...previous, state: 'loading', error: '' }));
    try {
      const result = await adminRequest(path);
      setRemote({ state: 'ready', data: result.data, etag: result.etag, error: '' });
    } catch (error) {
      setRemote({ state: 'error', data: null, etag: null, error: error.message });
    }
  }, [path]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  return [remote, load, setRemote];
}

function LoginScreen({ onLogin }) {
  const [values, setValues] = useState({ login: '', password: '' });
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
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
    <img src={logo} alt="AMEMCO" /><p className="admin-eyebrow">Content management</p>
    <h1>Sign in to MEP Manage</h1><p>Use your staff account to manage published site content.</p>
    <form onSubmit={submit}>
      <label htmlFor="admin-login">Username or email</label><input id="admin-login" autoComplete="username" required value={values.login} onChange={(event) => setValues((old) => ({ ...old, login: event.target.value }))} />
      <label htmlFor="admin-password">Password</label><input id="admin-password" type="password" autoComplete="current-password" required value={values.password} onChange={(event) => setValues((old) => ({ ...old, password: event.target.value }))} />
      <Notice state="error">{message}</Notice><button className="admin-primary" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </div></main>;
}

function AdminShell({ user, permissions, onLogout, children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef(null);
  const sidebar = useRef(null);
  const visible = navItems.filter(([, , permission]) => !permission || permissions.includes(permission));
  const menuIsOpen = menuOpen;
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
      <Link to="/" className="admin-brand" onClick={() => setMenuOpen(false)}><img src={logo} alt="AMEMCO" /><span>Manage</span></Link>
      <nav aria-label="Admin sections">{visible.map(([href, title]) => <NavLink key={href} end={href === '/'} to={href} onClick={() => setMenuOpen(false)}>{title}</NavLink>)}</nav>
    </aside>
    {menuIsOpen && <button type="button" className="admin-scrim" aria-label="Close navigation" onClick={() => { setMenuOpen(false); menuButton.current?.focus(); }} />}
    <div className="admin-main-column"><header className="admin-topbar">
      <button ref={menuButton} type="button" className="admin-menu-toggle" aria-label={menuIsOpen ? 'Close navigation' : 'Open navigation'} aria-controls="admin-navigation" aria-expanded={menuIsOpen} onClick={() => setMenuOpen((open) => !open)}>☰</button>
      <span className="admin-topbar-title">MEP Manage</span><span className="admin-user">{user?.displayName || 'Staff'}</span>
      <button type="button" className="admin-quiet" onClick={onLogout}>Log out</button>
    </header><main id="admin-main" tabIndex="-1" className="admin-content">{children}</main></div>
  </div>;
}

function Overview() {
  const [remote, reload] = useRemote('/overview');
  if (remote.state === 'loading') return <div className="admin-panel" role="status">Loading overview…</div>;
  if (remote.state === 'error') return <Notice state="error" retry={reload}>{remote.error}</Notice>;
  const counts = remote.data?.counts || remote.data || {};
  const numbers = Object.entries(counts).flatMap(([group, value]) => {
    if (typeof value === 'number') return [[group, value]];
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    return Object.entries(value).flatMap(([key, count]) => {
      if (typeof count === 'number') return [[`${group} ${key}`, count]];
      if (!count || typeof count !== 'object' || Array.isArray(count)) return [];
      return Object.entries(count).filter(([, nested]) => typeof nested === 'number').map(([nestedKey, nested]) => [`${group} ${key} ${nestedKey}`, nested]);
    });
  });
  const events = rows(remote.data?.recentAuditEvents || remote.data?.recentEvents);
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Workspace</p><h1>Overview</h1><p>Current data from the MEP API.</p></div>
    {numbers.length ? <div className="admin-stats">{numbers.map(([key, value]) => <div className="admin-stat" key={key}><span>{label(key)}</span><strong>{value}</strong></div>)}</div> : <div className="admin-panel">No overview counts are available for this account.</div>}
    <section className="admin-panel"><h2>Recent activity</h2>{events.length ? <ul className="admin-activity">{events.map((event, index) => <li key={event.id || index}><strong>{event.action || 'Activity'}</strong><span>{event.createdAt || event.timestamp || ''}</span></li>)}</ul> : <p>No recent activity is available.</p>}</section>
  </>;
}

function PageDirectory() {
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Content</p><h1>Pages</h1><p>Edit the eight fixed page and detail templates.</p></div>
    <div className="admin-card-grid">{pageKeys.map((key) => <Link className="admin-list-card" to={`/pages/${key}`} key={key}><strong>{label(key)}</strong><span>Page metadata and sections →</span></Link>)}</div>
  </>;
}

function ResourceList({ resource, title }) {
  const [remote, reload] = useRemote(`/${resource}`);
  const [action, setAction] = useState('');
  const permissions = useContext(PermissionContext);
  const items = rows(remote.data);
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Content library</p><h1>{title}</h1><p>{items.length ? `${items.length} records available` : 'Records from the MEP API'}</p></div>
    {['hero-slides', 'partners', 'industries', 'testimonials'].includes(resource) && permissions.includes('content.publish') && remote.state === 'ready' && <div className="admin-toolbar"><button type="button" onClick={async () => {
      if (!window.confirm(`Publish the current ${title.toLowerCase()} collection?`)) return;
      setAction('Publishing…');
      try { await adminRequest(`/${resource}/publish`, { method: 'POST', etag: remote.etag }); await reload(); setAction('Collection published.'); }
      catch (error) { setAction(error.message); }
    }}>Publish collection</button><span role="status">{action}</span></div>}
    {remote.state === 'loading' && <div className="admin-panel" role="status">Loading {title.toLowerCase()}…</div>}
    {remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
    {remote.state === 'ready' && (items.length ? <div className="admin-card-grid">{items.map((item) => {
      const id = item.slug || item.id;
      const name = item.cardTitle || item.title || item.displayName || item.name || item.originalFilename || id;
      return <Link className="admin-list-card" key={id} to={`/${resource}/${pathPart(id)}`}><strong>{name}</strong><span>{item.status || item.state || item.category || label(resource)} →</span></Link>;
    })}</div> : <div className="admin-panel">No records are available.</div>)}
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

function Fields({ value, path = [], onChange }) {
  if (Array.isArray(value)) {
    return <div className="admin-array">{value.map((item, index) => <fieldset key={item?.id || index}><legend>Item {index + 1}</legend>
      {value.length > 1 && <div className="admin-item-actions"><button type="button" disabled={index === 0} onClick={() => {
        const next = [...value]; [next[index - 1], next[index]] = [next[index], next[index - 1]];
        onChange(path, next.map((entry, position) => entry && typeof entry === 'object' && 'order' in entry ? { ...entry, order: position } : entry));
      }}>Move up</button><button type="button" disabled={index === value.length - 1} onClick={() => {
        const next = [...value]; [next[index + 1], next[index]] = [next[index], next[index + 1]];
        onChange(path, next.map((entry, position) => entry && typeof entry === 'object' && 'order' in entry ? { ...entry, order: position } : entry));
      }}>Move down</button></div>}
      <Fields value={item} path={[...path, index]} onChange={onChange} />
    </fieldset>)}</div>;
  }
  if (value && typeof value === 'object') {
    return <div className="admin-fields">{value.url && <img className="admin-media-preview" src={value.url} alt={value.alt || 'Selected media preview'} loading="lazy" />}
      {Object.entries(value).map(([key, item]) => <div className="admin-field" key={key}>
        {(item && typeof item === 'object') ? <><h3>{label(key)}</h3><Fields value={item} path={[...path, key]} onChange={onChange} /></> :
          <Field value={item} name={key} path={[...path, key]} disabled={immutableKeys.has(key) || key === 'order'} onChange={onChange} />}
      </div>)}
    </div>;
  }
  return <Field value={value} name={String(path.at(-1))} path={path} onChange={onChange} />;
}

function Field({ value, name, path, onChange, disabled = false }) {
  const id = `field-${path.join('-')}`;
  const title = label(name);
  if (typeof value === 'boolean') return <label className="admin-check" htmlFor={id}><input id={id} type="checkbox" checked={value} disabled={disabled} onChange={(event) => onChange(path, event.target.checked)} />{title}</label>;
  if (typeof value === 'number') return <><label htmlFor={id}>{title}</label><input id={id} type="number" value={value} disabled={disabled} onChange={(event) => onChange(path, Number(event.target.value))} /></>;
  if (value === null) return <><label htmlFor={id}>{title}</label><input id={id} value="" placeholder="Not set" disabled={disabled} onChange={(event) => onChange(path, event.target.value || null)} /></>;
  const text = String(value);
  return <><label htmlFor={id}>{title}</label>{text.length > 100 || /body|description|message|quote/i.test(name) ?
    <textarea id={id} rows={Math.min(8, Math.max(3, Math.ceil(text.length / 90)))} value={text} disabled={disabled} onChange={(event) => onChange(path, event.target.value)} /> :
    <input id={id} value={text} disabled={disabled} onChange={(event) => onChange(path, event.target.value)} />}</>;
}

function editablePatch(original, edited) {
  return Object.fromEntries(Object.entries(edited).filter(([key, value]) => !immutableKeys.has(key) && key !== 'order' && JSON.stringify(value) !== JSON.stringify(original[key])));
}

function RecordEditor({ endpoint, title, publishEndpoint = endpoint, canPublish = true, editableFields }) {
  const permissions = useContext(PermissionContext);
  const allowPublish = canPublish && permissions.includes('content.publish');
  const [remote, reload] = useRemote(endpoint);
  const [draft, setDraft] = useState(null);
  const [notice, setNotice] = useState({ state: '', message: '' });
  const [preview, setPreview] = useState(null);
  const [revisions, setRevisions] = useState(null);
  const original = remote.data;
  const current = draft || original;
  const dirty = Boolean(original && draft && Object.keys(editablePatch(original, draft)).length);
  const mediaPoint = editableFields && current?.focalPoint;
  const validMediaPoint = !mediaPoint || ['x', 'y'].every((axis) => typeof mediaPoint[axis] === 'number' && Number.isFinite(mediaPoint[axis]) && mediaPoint[axis] >= 0 && mediaPoint[axis] <= 1);

  useEffect(() => {
    const onBeforeUnload = (event) => { if (dirty) event.preventDefault(); };
    const onLinkClick = (event) => {
      const link = event.target.closest('a[href]');
      if (dirty && link && new URL(link.href).origin === window.location.origin && !window.confirm('Discard unsaved changes?')) {
        event.preventDefault(); event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onLinkClick, true);
    return () => { window.removeEventListener('beforeunload', onBeforeUnload); document.removeEventListener('click', onLinkClick, true); };
  }, [dirty]);

  const change = (path, value) => setDraft((previous) => updatedObject(previous || original, path, value));
  const changeMediaPoint = (axis, raw) => {
    const next = { x: current.focalPoint?.x ?? '', y: current.focalPoint?.y ?? '', [axis]: raw === '' ? '' : Number(raw) };
    change(['focalPoint'], next.x === '' && next.y === '' ? null : next);
  };
  const save = async () => {
    const patch = editablePatch(original, current);
    if (!Object.keys(patch).length || !validMediaPoint) return;
    setNotice({ state: 'pending', message: 'Saving draft…' });
    try {
      await adminRequest(endpoint, { method: 'PATCH', body: patch, etag: remote.etag });
      setDraft(null); await reload();
      setNotice({ state: 'success', message: 'Draft saved.' });
    } catch (error) { setNotice({ state: 'error', message: error.status === 409 ? 'This draft changed elsewhere. Reload before editing again.' : error.message }); }
  };
  const runAction = async (suffix, titleText) => {
    setNotice({ state: 'pending', message: `${titleText}…` });
    try {
      const result = await adminRequest(`${publishEndpoint}${suffix}`, { method: 'POST', etag: remote.etag });
      await reload(); setDraft(null);
      setNotice({ state: 'success', message: `${titleText} complete${result.data?.releaseId ? ` — release ${result.data.releaseId}` : ''}.` });
    } catch (error) { setNotice({ state: 'error', message: error.message }); }
  };
  if (remote.state === 'loading') return <div className="admin-panel" role="status">Loading {title.toLowerCase()}…</div>;
  if (remote.state === 'error') return <Notice state="error" retry={reload}>{remote.error}</Notice>;
  if (!current || typeof current !== 'object') return <div className="admin-panel">No editable record is available.</div>;
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Draft editor</p><h1>{title}</h1><p>{current.publicationStatus || current.status || 'Draft'}{dirty ? ' · Unsaved changes' : ''}</p></div>
    <div className="admin-toolbar"><button type="button" className="admin-primary" disabled={!dirty || !validMediaPoint || notice.state === 'pending'} onClick={save}>Save draft</button>
      {canPublish && <button type="button" onClick={async () => { try { const result = await adminRequest(`${publishEndpoint}/preview`); setPreview(result.data); } catch (error) { setNotice({ state: 'error', message: error.message }); } }}>Preview</button>}
      {allowPublish && <>
      <button type="button" disabled={dirty} onClick={() => { if (window.confirm('Publish this saved draft?')) runAction('/publish', 'Publish'); }}>Publish</button>
      <button type="button" onClick={async () => { try { const result = await adminRequest(`${publishEndpoint}/revisions`); setRevisions(rows(result.data)); } catch (error) { setNotice({ state: 'error', message: error.message }); } }}>History</button></>}
    </div><Notice state={notice.state}>{notice.message}</Notice>
    <div className="admin-panel admin-editor">{editableFields ? <>
      {current.url && <img className="admin-media-preview" src={current.url} alt={current.alt || 'Selected media preview'} />}
      <p>{current.originalFilename} · {current.width} × {current.height}</p>
      <div className="admin-fields"><label htmlFor="media-detail-alt">Alternative text</label><input id="media-detail-alt" maxLength={500} value={current.alt || ''} onChange={(event) => change(['alt'], event.target.value)} />
        <fieldset><legend>Focal point (optional)</legend><label htmlFor="media-focal-x">Horizontal, 0 to 1</label><input id="media-focal-x" type="number" min="0" max="1" step="0.01" value={current.focalPoint?.x ?? ''} onChange={(event) => changeMediaPoint('x', event.target.value)} />
          <label htmlFor="media-focal-y">Vertical, 0 to 1</label><input id="media-focal-y" type="number" min="0" max="1" step="0.01" value={current.focalPoint?.y ?? ''} onChange={(event) => changeMediaPoint('y', event.target.value)} /></fieldset>
        {!validMediaPoint && <p role="alert">Enter both focal coordinates between 0 and 1, or clear both.</p>}</div>
    </> : <Fields value={current} onChange={change} />}</div>
    {preview && <section className="admin-panel"><h2>Private preview</h2><pre>{JSON.stringify(preview, null, 2)}</pre><button type="button" onClick={() => setPreview(null)}>Close preview</button></section>}
    {revisions && <section className="admin-panel"><h2>Revisions</h2>{revisions.length ? <ul>{revisions.map((revision) => <li key={revision.id}><span>{revision.createdAt || revision.revisionNumber || revision.id}</span> <button type="button" onClick={() => { if (window.confirm('Restore this revision to a new draft?')) runAction(`/restore/${pathPart(revision.id)}`, 'Restore'); }}>Restore to draft</button></li>)}</ul> : <p>No revisions are available.</p>}</section>}
  </>;
}

function PageEditor() {
  const { pageKey } = useParams();
  const [remote, reload] = useRemote(`/pages/${pageKey}/sections`);
  const [orderMessage, setOrderMessage] = useState('');
  const sections = rows(remote.data);
  const moveSection = async (index, direction) => {
    const next = [...sections];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setOrderMessage('Saving section order…');
    try {
      await adminRequest(`/pages/${pageKey}/section-order`, { method: 'PATCH', body: { sectionKeys: next.map((section) => section.key) }, etag: remote.etag });
      await reload(); setOrderMessage('Section order saved.');
    } catch (error) { setOrderMessage(error.message); }
  };
  return <><RecordEditor key={pageKey} endpoint={`/pages/${pageKey}`} title={`${label(pageKey)} page`} />
    <section className="admin-panel"><h2>Sections</h2>
      {remote.state === 'loading' && <p role="status">Loading sections…</p>}
      {remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
      {remote.state === 'ready' && (sections.length ? <div className="admin-card-grid">{sections.map((section, index) => <div className="admin-list-card" key={section.key}><Link to={`/pages/${pageKey}/sections/${section.key}`}><strong>{label(section.key)}</strong></Link><span>{section.enabled ? 'Enabled' : 'Disabled'} · {section.type}</span><div className="admin-item-actions"><button type="button" disabled={index === 0} onClick={() => moveSection(index, -1)}>Move up</button><button type="button" disabled={index === sections.length - 1} onClick={() => moveSection(index, 1)}>Move down</button></div></div>)}</div> : <p>No sections are available.</p>)}
      <p role="status">{orderMessage}</p>
    </section>
  </>;
}

function MediaLibrary() {
  const [file, setFile] = useState(null);
  const [alt, setAlt] = useState('');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [remote, reload] = useRemote('/media');
  const send = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!file) return;
    setBusy(true); setMessage('Uploading…'); setProgress(0);
    try { await uploadMedia(file, alt.trim(), setProgress); setMessage('Media uploaded.'); setFile(null); setAlt(''); formElement.reset(); await reload(); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Assets</p><h1>Media library</h1><p>Public images and logos used by the site.</p></div>
    <form className="admin-panel admin-upload" onSubmit={send}><h2>Upload media</h2><label htmlFor="media-file">Image file</label><input id="media-file" type="file" accept="image/*" required onChange={(event) => setFile(event.target.files?.[0] || null)} />
      <label htmlFor="media-alt">Alternative text</label><input id="media-alt" required value={alt} onChange={(event) => setAlt(event.target.value)} />
      <button type="submit" className="admin-primary" disabled={busy}>{busy ? `Uploading ${progress}%` : 'Upload image'}</button><p role="status">{message}</p></form>
    {remote.state === 'loading' && <div className="admin-panel" role="status">Loading media…</div>}
    {remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
    {remote.state === 'ready' && (rows(remote.data).length ? <div className="admin-media-grid">{rows(remote.data).map((item) => <Link key={item.id} to={`/media/${item.id}`} className="admin-media-card"><img src={item.url} alt={item.alt || ''} loading="lazy" /><strong>{item.originalFilename || item.alt || item.id}</strong><span>{item.width && item.height ? `${item.width} × ${item.height}` : item.state}</span></Link>)}</div> : <div className="admin-panel">No media assets are available.</div>)}
  </>;
}

function SubmissionList({ kind }) {
  const [remote, reload] = useRemote(`/submissions/${kind}`);
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Inbox</p><h1>{kind === 'contact' ? 'Contact messages' : 'Career submissions'}</h1></div>
    {remote.state === 'loading' && <div className="admin-panel" role="status">Loading submissions…</div>}
    {remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
    {remote.state === 'ready' && (rows(remote.data).length ? <div className="admin-card-grid">{rows(remote.data).map((item) => <Link key={item.id} className="admin-list-card" to={`/submissions/${kind}/${item.id}`}><strong>{item.firstName} {item.lastName}</strong><span>{item.status || 'Received'} · {item.createdAt || ''} →</span></Link>)}</div> : <div className="admin-panel">No submissions are available.</div>)}
  </>;
}

function SubmissionDetail() {
  const { kind, id } = useParams();
  const [remote, reload] = useRemote(`/submissions/${kind}/${id}`);
  const [status, setStatus] = useState('');
  const [message, setMessage] = useState('');
  if (remote.state === 'loading') return <div className="admin-panel" role="status">Loading submission…</div>;
  if (remote.state === 'error') return <Notice state="error" retry={reload}>{remote.error}</Notice>;
  const item = remote.data || {};
  const fields = Object.entries(item).filter(([key]) => !['id', 'status', 'resumeObjectKey', 'privateObjectKey'].includes(key));
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Private submission</p><h1>{kind === 'contact' ? 'Contact message' : 'Career submission'}</h1><p>{item.createdAt || ''}</p></div>
    <section className="admin-panel"><dl className="admin-details">{fields.map(([key, value]) => <React.Fragment key={key}><dt>{label(key)}</dt><dd>{typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')}</dd></React.Fragment>)}</dl>
      <div className="admin-toolbar"><label htmlFor="submission-status">Review status</label><select id="submission-status" value={status || item.status || 'received'} onChange={(event) => setStatus(event.target.value)}><option value="received">Received</option><option value="reviewed">Reviewed</option><option value="closed">Closed</option></select>
        <button type="button" onClick={async () => { try { await adminRequest(`/submissions/${kind}/${id}`, { method: 'PATCH', body: { status: status || item.status } }); setMessage('Status updated.'); await reload(); } catch (error) { setMessage(error.message); } }}>Save status</button>
        {kind === 'careers' && item.scanStatus === 'clean' && <button type="button" onClick={async () => { try { const result = await adminRequest(`/submissions/careers/${id}/download`, { method: 'POST' }); if (result.data?.url) window.open(result.data.url, '_blank', 'noopener,noreferrer'); } catch (error) { setMessage(error.message); } }}>Download clean resume</button>}
      </div><p role="status">{message}</p></section>
  </>;
}

function AuditHistory() {
  const [remote, reload] = useRemote('/audit-events');
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Accountability</p><h1>Audit history</h1></div>
    {remote.state === 'loading' && <div className="admin-panel" role="status">Loading audit events…</div>}
    {remote.state === 'error' && <Notice state="error" retry={reload}>{remote.error}</Notice>}
    {remote.state === 'ready' && <div className="admin-panel">{rows(remote.data).length ? <ul className="admin-activity">{rows(remote.data).map((event, index) => <li key={event.id || index}><strong>{event.action}</strong><span>{event.createdAt || event.timestamp}</span></li>)}</ul> : <p>No audit events are available.</p>}</div>}
  </>;
}

function StaffDirectory() {
  const [staff, reload] = useRemote('/staff');
  const [roles] = useRemote('/roles');
  const [form, setForm] = useState({ login: '', displayName: '', email: '', roles: [] });
  const [message, setMessage] = useState('');
  const roleItems = rows(roles.data);
  const create = async (event) => {
    event.preventDefault(); setMessage('Creating staff account…');
    try { await adminRequest('/staff', { method: 'POST', body: form }); await reload(); setForm({ login: '', displayName: '', email: '', roles: [] }); setMessage('Staff account created inactive. Send an invite after review.'); }
    catch (error) { setMessage(error.message); }
  };
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Access</p><h1>Staff & roles</h1><p>Only site administrators can manage accounts.</p></div>
    <form className="admin-panel admin-staff-form" onSubmit={create}><h2>Add staff account</h2>
      <label htmlFor="staff-login">Login</label><input id="staff-login" required value={form.login} onChange={(event) => setForm((old) => ({ ...old, login: event.target.value }))} />
      <label htmlFor="staff-name">Display name</label><input id="staff-name" required value={form.displayName} onChange={(event) => setForm((old) => ({ ...old, displayName: event.target.value }))} />
      <label htmlFor="staff-email">Email</label><input id="staff-email" type="email" required value={form.email} onChange={(event) => setForm((old) => ({ ...old, email: event.target.value }))} />
      <fieldset><legend>Roles</legend>{roleItems.map((role) => { const key = role.key || role.name; return <label className="admin-check" key={key}><input type="checkbox" checked={form.roles.includes(key)} onChange={(event) => setForm((old) => ({ ...old, roles: event.target.checked ? [...old.roles, key] : old.roles.filter((item) => item !== key) }))} />{role.displayName || label(key)}</label>; })}</fieldset>
      <button type="submit" className="admin-primary" disabled={!roleItems.length}>Create inactive account</button><p role="status">{message}</p></form>
    {staff.state === 'loading' && <div className="admin-panel" role="status">Loading staff…</div>}
    {staff.state === 'error' && <Notice state="error" retry={reload}>{staff.error}</Notice>}
    {staff.state === 'ready' && (rows(staff.data).length ? <div className="admin-card-grid">{rows(staff.data).map((person) => <Link className="admin-list-card" to={`/staff/${person.id}`} key={person.id}><strong>{person.displayName}</strong><span>{person.isActive ? 'Active' : 'Inactive'} · {(person.roles || []).join(', ')} →</span></Link>)}</div> : <div className="admin-panel">No staff accounts are available.</div>)}
  </>;
}

function StaffDetail() {
  const { id } = useParams();
  const [remote, reload] = useRemote(`/staff/${id}`);
  const [roles] = useRemote('/roles');
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  if (remote.state === 'loading') return <div className="admin-panel" role="status">Loading staff account…</div>;
  if (remote.state === 'error') return <Notice state="error" retry={reload}>{remote.error}</Notice>;
  const person = remote.data || {};
  const currentRoles = selected || person.roles || [];
  return <><div className="admin-page-heading"><p className="admin-eyebrow">Staff account</p><h1>{person.displayName || person.login}</h1><p>{person.isActive ? 'Active' : 'Inactive'}</p></div>
    <section className="admin-panel"><p>{person.email}</p><fieldset><legend>Assigned roles</legend>{rows(roles.data).map((role) => { const key = role.key || role.name; return <label className="admin-check" key={key}><input type="checkbox" checked={currentRoles.includes(key)} onChange={(event) => setSelected(event.target.checked ? [...currentRoles, key] : currentRoles.filter((item) => item !== key))} />{role.displayName || label(key)}</label>; })}</fieldset>
      <div className="admin-toolbar"><button type="button" disabled={!selected} onClick={async () => { try { await adminRequest(`/staff/${id}/roles`, { method: 'PUT', body: { roles: currentRoles } }); setSelected(null); await reload(); setMessage('Roles updated.'); } catch (error) { setMessage(error.message); } }}>Save roles</button>
        <button type="button" onClick={async () => { if (!window.confirm('Send a one-use staff invitation?')) return; try { await adminRequest(`/staff/${id}/invite`, { method: 'POST' }); setMessage('Invitation requested.'); } catch (error) { setMessage(error.message); } }}>Send invite</button></div><p role="status">{message}</p>
    </section>
  </>;
}

function RecordRoute({ resource }) {
  const { id } = useParams();
  const endpoint = `/${resource}/${pathPart(id)}`;
  const collection = ['hero-slides', 'partners', 'industries', 'testimonials'].includes(resource);
  return <RecordEditor key={endpoint} endpoint={endpoint} title={`${label(resource)} · ${id}`} publishEndpoint={collection ? `/${resource}` : endpoint} canPublish={resource !== 'media'} editableFields={resource === 'media' ? ['alt', 'focalPoint'] : undefined} />;
}

function Permission({ allowed, children }) {
  return allowed ? children : <div className="admin-panel" role="alert"><h1>Access denied</h1><p>Your account does not have permission to open this area.</p></div>;
}

function AdminRoutes({ permissions }) {
  const canEdit = permissions.includes('content.edit');
  const canReview = permissions.includes('submissions.review');
  const canManage = permissions.includes('staff.manage');
  return <PermissionContext.Provider value={permissions}><Routes>
    <Route path="/" element={<Overview />} />
    <Route path="/pages" element={<Permission allowed={canEdit}><PageDirectory /></Permission>} />
    <Route path="/pages/:pageKey" element={<Permission allowed={canEdit}><PageEditor /></Permission>} />
    <Route path="/pages/:pageKey/sections/:sectionKey" element={<Permission allowed={canEdit}><SectionRoute /></Permission>} />
    {collections.map(([resource, title]) => <React.Fragment key={resource}>
      <Route path={`/${resource}`} element={<Permission allowed={canEdit}>{resource === 'media' ? <MediaLibrary /> : <ResourceList resource={resource} title={title} />}</Permission>} />
      <Route path={`/${resource}/:id`} element={<Permission allowed={canEdit}><RecordRoute resource={resource} /></Permission>} />
    </React.Fragment>)}
    <Route path="/site" element={<Permission allowed={canEdit}><RecordEditor endpoint="/site" title="Site & footer" /></Permission>} />
    <Route path="/submissions/:kind" element={<Permission allowed={canReview}><SubmissionRoute /></Permission>} />
    <Route path="/submissions/:kind/:id" element={<Permission allowed={canReview}><SubmissionDetail /></Permission>} />
    <Route path="/audit-events" element={<Permission allowed={permissions.includes('content.publish') || canManage}><AuditHistory /></Permission>} />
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
  if (auth.state === 'loading') return <main className="admin-login-page" role="status">Checking your session…</main>;
  if (auth.state === 'error') return <main className="admin-login-page"><Notice state="error" retry={refresh}>{auth.error}</Notice></main>;
  if (auth.state === 'anonymous') return <LoginScreen onLogin={onLogin} />;
  return <AdminShell user={auth.user} permissions={auth.permissions} onLogout={onLogout}><Notice state="error">{auth.error}</Notice><AdminRoutes permissions={auth.permissions} /></AdminShell>;
}
