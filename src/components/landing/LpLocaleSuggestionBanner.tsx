import React, { useEffect, useRef, useState } from 'react';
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
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const useModal = currentLocale !== 'ja';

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

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!useModal || !suggestion || !dialog) {
      return undefined;
    }
    if (!dialog.open) {
      dialog.showModal();
    }
    const onBackdropClick = (event: MouseEvent): void => {
      if (event.target === dialog) {
        persistLpLocaleBannerDismissed();
        setSuggestion(null);
      }
    };
    dialog.addEventListener('click', onBackdropClick);
    return () => {
      dialog.removeEventListener('click', onBackdropClick);
    };
  }, [suggestion, useModal]);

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

  if (useModal) {
    return (
      <dialog
        ref={dialogRef}
        aria-labelledby="lp-locale-suggestion-title"
        className="lp-locale-modal m-auto w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-white/15 bg-[#101c31] p-5 text-white shadow-2xl backdrop:bg-black/60"
        onCancel={(event) => {
          event.preventDefault();
          handleDismiss();
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <a
            id="lp-locale-suggestion-title"
            href={suggestion.url}
            hrefLang={suggestion.lang}
            lang={suggestion.lang}
            dir={suggestion.dir}
            onClick={handleNavigate}
            className="min-w-0 text-base leading-snug text-white"
          >
            <strong className="font-semibold underline underline-offset-2">{suggestion.message}</strong>
            <span dir="ltr" className="ml-1 text-sm text-slate-300">
              ({suggestion.label})
            </span>
          </a>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={suggestion.dismissLabel}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg leading-none text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
      </dialog>
    );
  }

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
