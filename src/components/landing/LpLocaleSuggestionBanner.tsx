import React, { useEffect, useState } from 'react';
import type { AppLocale } from '@/i18n/locales';
import {
  persistLpLocaleManualSelection,
  readLpLocaleManualCookie,
  resolveExplicitUrlLocaleOverride,
} from '@/utils/lpLocaleRedirect';
import {
  persistLpLocaleBannerDismissed,
  readLpLocaleBannerDismissed,
  resolveLpLocaleSuggestion,
  type LpLocaleSuggestion,
} from '@/utils/lpLocaleSuggestion';

interface LpLocaleSuggestionBannerProps {
  currentLocale: AppLocale;
}

const readNavigatorLanguages = (): string[] => {
  if (typeof navigator === 'undefined') {
    return [];
  }
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return [...navigator.languages];
  }
  return navigator.language ? [navigator.language] : [];
};

export const LpLocaleSuggestionBanner: React.FC<LpLocaleSuggestionBannerProps> = ({
  currentLocale,
}) => {
  const [suggestion, setSuggestion] = useState<LpLocaleSuggestion | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const { search, hash } = window.location;
    const next = resolveLpLocaleSuggestion({
      currentLocaleKey: currentLocale,
      navigatorLanguages: readNavigatorLanguages(),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      dismissed: readLpLocaleBannerDismissed(),
      manualLocaleCookie: readLpLocaleManualCookie(),
      explicitUrlLocale: resolveExplicitUrlLocaleOverride(search, hash),
    });
    setSuggestion(next);
  }, [currentLocale]);

  if (!suggestion) {
    return null;
  }

  const handleNavigate = (): void => {
    if (typeof window !== 'undefined') {
      persistLpLocaleManualSelection(window.location.hostname);
    }
  };

  const handleDismiss = (): void => {
    persistLpLocaleBannerDismissed();
    setSuggestion(null);
  };

  return (
    <div
      role="region"
      aria-label={suggestion.message}
      className="border-b border-white/10 bg-[#101c31]/95 text-xs"
      style={{ color: 'var(--lp-ink-muted)' }}
    >
      <div className="lp-container flex items-center justify-center gap-2 py-1.5">
        <a
          href={suggestion.url}
          hrefLang={suggestion.lang}
          lang={suggestion.lang}
          dir={suggestion.dir}
          onClick={handleNavigate}
          className="inline-flex min-w-0 items-center gap-1.5 text-[var(--lp-ink)] transition-colors hover:text-[var(--lp-gold-deep)]"
        >
          <span className="truncate font-medium underline underline-offset-2">
            {suggestion.message}
          </span>
          <span
            dir="ltr"
            className="shrink-0 text-[11px]"
            style={{ color: 'var(--lp-ink-muted)' }}
          >
            ({suggestion.label})
          </span>
        </a>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={suggestion.dismissLabel}
          className="ml-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-sm leading-none transition-colors hover:bg-white/10 hover:text-[var(--lp-ink)]"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
};
