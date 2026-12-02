export function safeExternalUrl(raw) {
  if (typeof raw !== 'string' || !/^https:\/\//i.test(raw.trim())) return null;
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'https:' && url.hostname.includes('.') ? url.href : null;
  } catch { return null; }
}

export function safeWebsiteUrl(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.startsWith('//') || /\s/.test(value)) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return safeExternalUrl(value);
  return safeExternalUrl(`https://${value}`);
}
