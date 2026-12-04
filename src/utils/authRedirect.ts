/** Accept only local app paths, never protocol-relative or external URLs. */
export const safeAuthRedirect = (value: string | null): string => {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || Array.from(value).some((char) => char.charCodeAt(0) < 32)) return '';
  try {
    const parsed = new URL(value, 'https://jazzify.jp');
    return parsed.origin === 'https://jazzify.jp' && parsed.pathname.startsWith('/') && !parsed.pathname.startsWith('//') ? `${parsed.pathname}${parsed.search}${parsed.hash}` : '';
  } catch {
    return '';
  }
};
