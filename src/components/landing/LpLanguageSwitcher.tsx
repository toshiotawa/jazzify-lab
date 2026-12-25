import React from 'react';
import { LOCALE_CONFIGS, PUBLISHED_LOCALES, type AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import {
  buildLocaleSwitcherHref,
  persistLpLocaleManualSelection,
} from '@/utils/lpLocaleRedirect';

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
  const { t } = useTranslation(currentLocale, 'common');

  if (PUBLISHED_LOCALES.length < 2) {
    return null;
  }

  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  const navigateToLocale = (target: AppLocale): void => {
    if (target === currentLocale) return;
    persistLpLocaleManualSelection(hostname);
    window.location.href = buildLocaleSwitcherHref(target, pathname, search);
  };

  if (variant === 'header') {
    return (
      <label className={`inline-flex items-center text-xs ${className}`.trim()}>
        <span className="sr-only">{t('account.languageLabel')}</span>
        <select
          aria-label={t('account.languageLabel')}
          value={currentLocale}
          onChange={(event) => {
            const target = PUBLISHED_LOCALES.find((loc) => loc === event.target.value);
            if (!target) return;
            navigateToLocale(target);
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
    <nav aria-label={t('account.languageLabel')} className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs ${className}`.trim()}>
      {PUBLISHED_LOCALES.map((loc) => {
        const config = LOCALE_CONFIGS[loc];
        const isCurrent = loc === currentLocale;
        return (
          <a
            key={loc}
            href={buildLocaleSwitcherHref(loc, pathname, search)}
            hrefLang={config.bcp47}
            aria-current={isCurrent ? 'page' : undefined}
            onClick={(event) => {
              if (isCurrent) return;
              event.preventDefault();
              navigateToLocale(loc);
            }}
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
