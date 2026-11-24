import React from 'react';
import { adminMediaUrl } from '../mediaUrl';

const title = (value) => String(value).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase());

function Heading({ value }) {
  if (!value?.segments) return null;
  return <h3 className="admin-preview-heading">{value.segments.map((segment, index) => <React.Fragment key={index}>{segment.emphasis ? <strong>{segment.text}</strong> : segment.text}{segment.breakAfter && <br />}</React.Fragment>)}</h3>;
}

function Image({ value, label }) {
  if (!value?.url) return <p>{title(label)}: no image available for preview.</p>;
  return <figure className="admin-preview-image"><img src={adminMediaUrl(value.url)} alt={value.alt || ''} /><figcaption>{title(label)} · {value.alt || 'Decorative image'} · {value.width ?? '?'} × {value.height ?? '?'}</figcaption></figure>;
}

function PreviewValue({ name, value }) {
  if (value == null) return null;
  if (name === 'heading' || name.endsWith('Heading')) return <Heading value={value} />;
  if (value && typeof value === 'object' && 'url' in value && 'id' in value) return <Image value={value} label={name} />;
  if (Array.isArray(value)) return <div className="admin-preview-group"><h4>{title(name)} ({value.length})</h4><ol>{value.map((item, index) => <li key={item?.id || index}>{typeof item === 'object' && item !== null ? Object.entries(item).filter(([key]) => !['id', 'order'].includes(key)).map(([key, entry]) => <PreviewValue key={key} name={key} value={entry} />) : String(item)}</li>)}</ol></div>;
  if (typeof value === 'object') return <div className="admin-preview-group"><h4>{title(name)}</h4>{Object.entries(value).filter(([key]) => !['id', 'order', 'key', 'type'].includes(key)).map(([key, entry]) => <PreviewValue key={key} name={key} value={entry} />)}</div>;
  if (typeof value === 'boolean') return <p><strong>{title(name)}:</strong> {value ? 'Yes' : 'No'}</p>;
  return <p><strong>{title(name)}:</strong> {String(value)}</p>;
}

export default function DraftPreview({ data }) {
  const sections = Array.isArray(data?.sections) ? [...data.sections].sort((a, b) => a.order - b.order) : null;
  return <div className="admin-draft-preview">
    <p>Current draft copy, ordering, and image associations returned by the private preview API.</p>
    {sections ? sections.filter((section) => section.enabled).map((section) => <section key={section.key} className="admin-preview-section" aria-label={title(section.key)}>
      <p className="admin-eyebrow">{title(section.key)}</p>
      {Object.entries(section.content || {}).map(([name, value]) => <PreviewValue key={name} name={name} value={value} />)}
      {Object.entries(section.media || {}).map(([name, value]) => <Image key={name} value={value} label={name} />)}
      {Object.entries(section.recordRefs || {}).map(([name, value]) => <p key={name} className="admin-preview-reference">{title(name)}: {Array.isArray(value) ? `${value.length} ordered references` : String(value)}</p>)}
    </section>) : Array.isArray(data) ? <div className="admin-preview-group">{data.map((item, index) => <section key={item.id || index} className="admin-preview-section"><h3>{title(item.title || item.displayName || `Item ${index + 1}`)}</h3>{Object.entries(item).filter(([key]) => !['id', 'order'].includes(key)).map(([name, value]) => <PreviewValue key={name} name={name} value={value} />)}</section>)}</div> :
      Object.entries(data || {}).filter(([name]) => !['id', 'slug', 'key', 'draftVersion'].includes(name)).map(([name, value]) => <PreviewValue key={name} name={name} value={value} />)}
  </div>;
}
