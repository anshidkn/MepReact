export function pickerModeForSlot(label, path) {
  const name = `${label} ${path.join(' ')}`;
  if (/logo|icon/i.test(name)) return 'logo';
  if (/background|decoration|decorative/i.test(name)) return 'background';
  return 'ordinary';
}

export function mediaOriginLabel(asset) {
  if (asset.origin === 'bundled') return 'Original bundled';
  if (asset.origin === 'uploaded') return 'Uploaded';
  return 'External';
}

export function selectableInPicker(asset, mode) {
  if (asset.state !== 'ready' || asset.archived) return false;
  return mode !== 'ordinary' || !asset.purposes?.length || asset.purposes.some((purpose) => !['background', 'system'].includes(purpose));
}
