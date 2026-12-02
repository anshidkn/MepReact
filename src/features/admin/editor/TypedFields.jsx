import { useEffect, useRef, useState } from 'react';
import { adminRequest, uploadMedia } from '../api/client';
import { adminMediaUrl } from '../mediaUrl';
import { useAdminToast, useConfirmAction } from '../feedbackContext';
import { mediaOriginLabel, pickerModeForSlot, selectableInPicker } from './mediaPickerPolicy';

const human = (value) => String(value).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
const publicMedia = (asset) => ({ id: asset.id, url: asset.url, alt: asset.alt, width: asset.width, height: asset.height, focalPoint: asset.focalPoint });
const ordered = (items) => items.map((item, index) => item && typeof item === 'object' && 'order' in item ? { ...item, order: index } : item);

function MediaField({ label, value, path, onChange, error, nullable }) {
  const confirmAction = useConfirmAction();
  const notify = useAdminToast();
  const [open, setOpen] = useState(false);
  const [assets, setAssets] = useState([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inFlight = useRef(null);
  useEffect(() => () => inFlight.current?.abort(), []);
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [file, setFile] = useState(null);
  const [alt, setAlt] = useState('');
  const [progress, setProgress] = useState(0);
  const defaultMode = pickerModeForSlot(label, path);
  const [mode, setMode] = useState(defaultMode);

  const load = async (offset = 0, term = query, category = mode) => {
    inFlight.current?.abort();
    const request = new AbortController();
    inFlight.current = request;
    if (!offset) { setAssets([]); setTotal(0); setLoaded(0); }
    setBusy(true); setMessage('');
    try {
      const kind = category === 'logo' ? 'public_logo' : category === 'ordinary' ? 'public_image' : 'all';
      const purpose = category === 'background' ? 'background' : 'all';
      const result = await adminRequest(`/media?limit=50&offset=${offset}&q=${encodeURIComponent(term)}&kind=${kind}&purpose=${purpose}&status=active`, { signal: request.signal });
      if (request.signal.aborted) return;
      const fetched = result.data || [];
      const selectable = fetched.filter((asset) => selectableInPicker(asset, category));
      setAssets((previous) => offset ? [...previous, ...selectable] : selectable);
      setLoaded(offset + fetched.length);
      setTotal(result.meta?.total ?? result.data?.length ?? 0);
    } catch (cause) { if (!request.signal.aborted) setMessage(cause.message); }
    finally { if (!request.signal.aborted) setBusy(false); }
  };
  const show = () => { setOpen(true); load(); };
  const upload = async (event) => {
    event.preventDefault();
    if (!file || busy || uploading) return;
    setUploading(true); setMessage(''); setProgress(0);
    try {
      const asset = await uploadMedia(file, alt.trim(), setProgress);
      onChange(path, publicMedia(asset));
      notify?.('Image uploaded and selected in the draft. Save and publish separately.');
      setOpen(false); setFile(null); setAlt(''); setMessage('');
    } catch (cause) { setMessage(cause.message); }
    finally { setUploading(false); }
  };
  return <div className="admin-field admin-image-field">
    <p className="admin-field-title">{human(label)}</p>
    {value?.url ? <img className="admin-media-preview" src={adminMediaUrl(value.url)} alt={value.alt || ''} /> : <p>No image selected.</p>}
    {value?.id && <p className="admin-image-caption">{value.alt || 'No alternative text'} · {value.width ?? '?'} × {value.height ?? '?'}</p>}
    <button type="button" onClick={show}>{value?.id ? 'Replace image' : 'Select image'}</button>
    {nullable && value?.id && <button type="button" onClick={() => confirmAction({ title: `Remove ${human(label)} image?`, description: 'This removes only the draft image reference. The media record, stored image, current publication, and history remain intact until separately published or managed.', confirmLabel: 'Remove reference', destructive: true, action: async () => onChange(path, null) })}>Remove image reference</button>}
    {error && <p className="admin-field-error" role="alert">{error}</p>}
    {open && <div className="admin-image-picker" role="region" aria-label={`${human(label)} image selection`}>
      <div className="admin-toolbar"><h3>Media library</h3><button type="button" disabled={uploading} onClick={() => { inFlight.current?.abort(); setOpen(false); }}>Close selection</button></div>
      {busy && <div className="admin-skeleton admin-skeleton-grid" role="status"><span className="admin-sr-only">Loading images…</span><div aria-hidden="true"><i /><i /><i /></div></div>}{uploading && <p role="status">Uploading {progress}%…</p>}
      {message && !uploading && <p role="alert">{message} <button type="button" onClick={() => load()}>Retry search</button></p>}{!message && !busy && !uploading && !assets.length && <p>No matching images.</p>}
      <label htmlFor={`image-search-${path.join('-')}`}>Search media library</label><input id={`image-search-${path.join('-')}`} type="search" disabled={uploading} value={query} onChange={(event) => { setQuery(event.target.value); load(0, event.target.value); }} />
      <label htmlFor={`image-kind-${path.join('-')}`}>Image category</label><select id={`image-kind-${path.join('-')}`} value={mode} disabled={uploading} onChange={(event) => { setMode(event.target.value); load(0, query, event.target.value); }}><option value="ordinary">Content images</option><option value="logo">Logos and icons</option><option value="background">Backgrounds and decorative</option><option value="all">Show all originals</option></select>
      <div className="admin-picker-grid">{assets.map((asset) => <button type="button" key={asset.id} className="admin-picker-item" disabled={uploading} onClick={() => { onChange(path, publicMedia(asset)); setOpen(false); }}>
        {asset.url ? <img src={adminMediaUrl(asset.url)} alt="" loading="lazy" /> : <span>Preview unavailable</span>}<span>{asset.originalFilename || asset.alt || asset.id}</span><span>{asset.width && asset.height ? `${asset.width} × ${asset.height}` : 'Size unavailable'} · {mediaOriginLabel(asset)}</span>
      </button>)}</div>
      {loaded < total && <button type="button" disabled={busy} onClick={() => load(loaded)}>Load more images</button>}
      <form className="admin-upload" onSubmit={upload}><h3>Upload a replacement</h3>
        <label htmlFor={`image-upload-${path.join('-')}`}>Image file</label><input id={`image-upload-${path.join('-')}`} type="file" accept="image/png,image/jpeg,image/webp" required onChange={(event) => setFile(event.target.files?.[0] || null)} />
        <label htmlFor={`image-alt-${path.join('-')}`}>Alternative text</label><input id={`image-alt-${path.join('-')}`} value={alt} onChange={(event) => setAlt(event.target.value)} maxLength={500} />
        <button type="submit" disabled={busy || uploading || !file}>Upload and select</button>
      </form>
    </div>}
  </div>;
}

function TypedField({ descriptor, value, path, onChange, errors }) {
  const confirmAction = useConfirmAction();
  const id = `admin-${path.join('-')}`;
  const label = descriptor.label || human(path.at(-1));
  const error = errors[path.join('.')]?.join(' ') || errors[path.at(-1)]?.join(' ');
  if (descriptor.kind === 'media') return <MediaField label={label} value={value} path={path} onChange={onChange} error={error} nullable={descriptor.nullable} />;
  if (descriptor.kind === 'object') {
    const content = value && typeof value === 'object' ? value : {};
    return <fieldset className="admin-typed-group"><legend>{human(label)}</legend>
      {Object.entries(descriptor.fields).filter(([key]) => Object.hasOwn(content, key)).map(([key, child]) => <TypedField key={key} descriptor={child} value={content[key]} path={[...path, key]} onChange={onChange} errors={errors} />)}
    </fieldset>;
  }
  if (descriptor.kind === 'array') {
    const items = Array.isArray(value) ? value : [];
    const set = (next) => onChange(path, ordered(next));
    return <fieldset className="admin-typed-group"><legend>{human(label)} ({items.length})</legend><div className="admin-array">
      {items.map((item, index) => <fieldset key={item?.id || index} className="admin-array-item"><legend>{human(descriptor.item.label || label)} {index + 1}</legend>
        <div className="admin-item-actions"><button type="button" disabled={index === 0} onClick={() => { const next = [...items]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; set(next); }}>Move up</button>
          <button type="button" disabled={index === items.length - 1} onClick={() => { const next = [...items]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; set(next); }}>Move down</button>
          {descriptor.removable && <button type="button" onClick={() => confirmAction({ title: `Remove ${human(descriptor.item.label || label)} ${index + 1}?`, description: 'This removes the item from the draft. Published content remains unchanged until you save and publish.', confirmLabel: 'Remove from draft', destructive: true, action: async () => set(items.filter((_, position) => position !== index)) })}>Remove</button>}</div>
        <TypedField descriptor={descriptor.item} value={item} path={[...path, index]} onChange={onChange} errors={errors} />
      </fieldset>)}
      {descriptor.create && <button type="button" onClick={() => set([...items, descriptor.create()])}>Add {human(descriptor.item.label || label).toLowerCase()}</button>}
    </div>{error && <p className="admin-field-error" role="alert">{error}</p>}</fieldset>;
  }
  if (descriptor.kind === 'boolean') return <div className="admin-field"><label className="admin-check" htmlFor={id}><input id={id} type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(path, event.target.checked)} />{human(label)}</label>{error && <p className="admin-field-error" role="alert">{error}</p>}</div>;
  const multiline = descriptor.kind === 'long' || path.includes('segments') || path.some((part) => typeof part === 'string' && /(Ids|Slugs)$/.test(part)) || ['displayName', 'copyrightTemplate'].includes(path.at(-1));
  return <div className="admin-field"><label htmlFor={id}>{human(label)}</label>
    {multiline ? <textarea id={id} rows={descriptor.kind === 'long' ? 4 : 2} value={value ?? ''} aria-invalid={Boolean(error)} onChange={(event) => onChange(path, event.target.value || (value === null ? null : ''))} /> :
      <input id={id} type={descriptor.kind === 'number' ? 'number' : 'text'} value={value ?? ''} title={typeof value === 'string' ? value : undefined} aria-invalid={Boolean(error)} onChange={(event) => onChange(path, descriptor.kind === 'number' ? (event.target.value === '' ? null : Number(event.target.value)) : event.target.value || (value === null ? null : ''))} />}
    {error && <p className="admin-field-error" role="alert">{error}</p>}</div>;
}

export default function TypedFields({ schema, value, onChange, errors = {} }) {
  if (!schema) return <p role="alert">No editor is defined for this content type.</p>;
  return <div className="admin-fields">{Object.entries(schema).filter(([key]) => Object.hasOwn(value, key)).map(([key, descriptor]) => <TypedField key={key} descriptor={descriptor} value={value[key]} path={[key]} onChange={onChange} errors={errors} />)}</div>;
}
