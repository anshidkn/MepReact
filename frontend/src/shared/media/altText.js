export function meaningfulAlt(authored, fallback) {
  return typeof authored === 'string' && authored.trim() ? authored : fallback;
}
