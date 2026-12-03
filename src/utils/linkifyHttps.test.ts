import { linkifyHttps } from '@/utils/linkifyHttps';

describe('linkifyHttps', () => {
  it('returns no segments for empty text', () => {
    expect(linkifyHttps('')).toEqual([]);
  });

  it('keeps plain text as a single segment', () => {
    expect(linkifyHttps('課題の説明です')).toEqual([{ kind: 'text', text: '課題の説明です' }]);
  });

  it('links https URLs and leaves surrounding text', () => {
    expect(linkifyHttps('資料 https://example.com/a を見て')).toEqual([
      { kind: 'text', text: '資料 ' },
      { kind: 'link', text: 'https://example.com/a', href: 'https://example.com/a' },
      { kind: 'text', text: ' を見て' },
    ]);
  });

  it('trims trailing punctuation from the link', () => {
    expect(linkifyHttps('参照: https://example.com/path.')).toEqual([
      { kind: 'text', text: '参照: ' },
      { kind: 'link', text: 'https://example.com/path', href: 'https://example.com/path' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('keeps query strings and links more than one URL', () => {
    expect(linkifyHttps('https://a.example/x?y=1 と https://b.example/z)')).toEqual([
      { kind: 'link', text: 'https://a.example/x?y=1', href: 'https://a.example/x?y=1' },
      { kind: 'text', text: ' と ' },
      { kind: 'link', text: 'https://b.example/z', href: 'https://b.example/z' },
      { kind: 'text', text: ')' },
    ]);
  });

  it('keeps a balanced closing parenthesis inside the URL', () => {
    expect(linkifyHttps('参照 https://example.com/wiki/Jazz_(music).')).toEqual([
      { kind: 'text', text: '参照 ' },
      {
        kind: 'link',
        text: 'https://example.com/wiki/Jazz_(music)',
        href: 'https://example.com/wiki/Jazz_(music)',
      },
      { kind: 'text', text: '.' },
    ]);
  });

  it('does not link http, javascript, or hostless https', () => {
    const input = 'http://example.com javascript:alert(1) https://';
    expect(linkifyHttps(input)).toEqual([{ kind: 'text', text: input }]);
  });
});
