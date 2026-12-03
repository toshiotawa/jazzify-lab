type LinkSegment =
  | { kind: 'text'; text: string }
  | { kind: 'link'; text: string; href: string };

const HTTPS_URL_PATTERN = /https:\/\/[^\s<>"']+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;

const isSafeHttpsUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.length > 0;
  } catch {
    return false;
  }
};

const splitTrailingPunctuation = (raw: string): { href: string; trailing: string } => {
  const match = raw.match(TRAILING_PUNCTUATION);
  if (!match || match[0].length >= raw.length) {
    return { href: raw, trailing: '' };
  }
  return {
    href: raw.slice(0, raw.length - match[0].length),
    trailing: match[0],
  };
};

export const linkifyHttps = (input: string): LinkSegment[] => {
  if (!input) {
    return [];
  }

  const segments: LinkSegment[] = [];
  let cursor = 0;

  for (const match of input.matchAll(HTTPS_URL_PATTERN)) {
    const start = match.index ?? 0;
    const raw = match[0];
    const { href, trailing } = splitTrailingPunctuation(raw);
    if (!isSafeHttpsUrl(href)) {
      continue;
    }

    if (start > cursor) {
      segments.push({ kind: 'text', text: input.slice(cursor, start) });
    }
    segments.push({ kind: 'link', text: href, href });
    cursor = start + raw.length;
    if (trailing) {
      segments.push({ kind: 'text', text: trailing });
    }
  }

  if (cursor < input.length) {
    segments.push({ kind: 'text', text: input.slice(cursor) });
  }

  return segments.length > 0 ? segments : [{ kind: 'text', text: input }];
};
