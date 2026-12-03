type LinkSegment =
  | { kind: 'text'; text: string }
  | { kind: 'link'; text: string; href: string };

const HTTPS_URL_PATTERN = /https:\/\/[^\s<>"']+/g;

const isSafeHttpsUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.length > 0;
  } catch {
    return false;
  }
};

const isAlwaysTrailing = (char: string): boolean =>
  char === '.' || char === ',' || char === ';' || char === ':' || char === '!' || char === '?' || char === ']';

const splitTrailingPunctuation = (raw: string): { href: string; trailing: string } => {
  let end = raw.length;
  while (end > 0) {
    const char = raw[end - 1] ?? '';
    if (isAlwaysTrailing(char)) {
      end -= 1;
      continue;
    }
    if (char === ')') {
      let open = 0;
      let close = 0;
      for (let index = 0; index < end; index += 1) {
        const current = raw[index];
        if (current === '(') open += 1;
        else if (current === ')') close += 1;
      }
      if (close > open) {
        end -= 1;
        continue;
      }
    }
    break;
  }
  if (end === 0 || end === raw.length) {
    return { href: raw, trailing: '' };
  }
  return {
    href: raw.slice(0, end),
    trailing: raw.slice(end),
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
