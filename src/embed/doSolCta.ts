type DoSolCtaKind = 'signup' | 'lp';

export interface DoSolCtaTarget {
  kind: DoSolCtaKind;
  href: string;
  target: '_top' | '_blank';
}

const resolveDoSolCtaKind = (cta: string | null): DoSolCtaKind => (
  cta === 'signup' ? 'signup' : 'lp'
);

export const resolveDoSolCtaTarget = (
  cta: string | null,
  origin: string,
): DoSolCtaTarget => {
  if (resolveDoSolCtaKind(cta) === 'signup') {
    return { kind: 'signup', href: '/signup', target: '_top' };
  }
  const safeOrigin = origin.replace(/\/$/, '');
  return {
    kind: 'lp',
    href: `${safeOrigin}/?utm_source=do_sol&utm_medium=web&utm_campaign=do_sol_embed`,
    target: '_blank',
  };
};

export const buildDoSolSharePageUrl = (origin: string): string => (
  `${origin.replace(/\/$/, '')}/embed/do-sol?from=share`
);

export const buildDoSolShareUrl = (text: string, pageUrl: string): string => (
  `https://twitter.com/intent/tweet?text=${encodeURIComponent(`${text} ${pageUrl}`)}`
);
