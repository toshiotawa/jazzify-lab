const readCookie = (name: string): string | null => {
  if (typeof document === 'undefined') {
    return null;
  }
  const prefix = `${name}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length).trim();
      return value.length > 0 ? value : null;
    }
  }
  return null;
};

/** Meta browser Pixel cookie (`_fbp`). */
const getMetaFbp = (): string | null => readCookie('_fbp');

/**
 * Meta click cookie (`_fbc`). Prefer existing cookie; otherwise build from `fbclid` query.
 * Format: `fb.1.<timestamp>.<fbclid>`
 */
const getMetaFbc = (): string | null => {
  const existing = readCookie('_fbc');
  if (existing) {
    return existing;
  }
  if (typeof window === 'undefined') {
    return null;
  }
  const fbclid = new URLSearchParams(window.location.search).get('fbclid')?.trim();
  if (!fbclid) {
    return null;
  }
  return `fb.1.${Date.now()}.${fbclid}`;
};

export const getMetaClickIds = (): { fbp: string | null; fbc: string | null } => ({
  fbp: getMetaFbp(),
  fbc: getMetaFbc(),
});
