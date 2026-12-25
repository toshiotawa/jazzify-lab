import React from 'react';
import { LOCALE_CONFIGS, PUBLISHED_LOCALES, type AppLocale } from '@/i18n/locales';

interface LpLanguageSwitcherProps {
  currentLocale: AppLocale;
  variant?: 'footer' | 'header';
  className?: string;
}

/**
 * Crawlable cross-subdomain language switcher rendered from PUBLISHED_LOCALES.
 * Hidden automatically when fewer than 2 locales are published.
 */
export const LpLanguageSwitcher: React.FC<LpLanguageSwitcherProps> = ({
  currentLocale,
  variant = 'footer',
  className = '',
}) => {
  if (PUBLISHED_LOCALES.length < 2) {
    return null;
  }

  const currentPath =
    typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/';

  if (variant === 'header') {
    return (
      <label className={`inline-flex items-center text-xs ${className}`.trim()}>
        <span className="sr-only">Language</span>
        <select
          aria-label="Language"
          value={currentLocale}
          onChange={(event) => {
            const target = PUBLISHED_LOCALES.find((loc) => loc === event.target.value);
            if (!target || target === currentLocale) return;
            window.location.href = `${LOCALE_CONFIGS[target].origin}${currentPath}`;
          }}
          className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-[var(--lp-ink-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--lp-gold)]"
        >
          {PUBLISHED_LOCALES.map((loc) => (
            <option key={loc} value={loc} className="bg-slate-900 text-white">
              {LOCALE_CONFIGS[loc].nativeName}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <nav aria-label="Language" className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs ${className}`.trim()}>
      {PUBLISHED_LOCALES.map((loc) => {
        const config = LOCALE_CONFIGS[loc];
        const isCurrent = loc === currentLocale;
        return (
          <a
            key={loc}
            href={`${config.origin}${currentPath}`}
            hrefLang={config.bcp47}
            aria-current={isCurrent ? 'page' : undefined}
            className={
              isCurrent
                ? 'font-bold text-[var(--lp-gold-deep)] underline underline-offset-4'
                : 'text-[var(--lp-ink-muted)] transition-colors hover:text-[var(--lp-gold-deep)]'
            }
          >
            {config.nativeName}
          </a>
        );
      })}
    </nav>
  );
};
