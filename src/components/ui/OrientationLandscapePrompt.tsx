import React, { useEffect, useState } from 'react';
import { FaMobileAlt, FaTimes } from 'react-icons/fa';
import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

interface OrientationLandscapePromptProps {
  isEnglishCopy?: boolean;
  locale?: AppLocale;
}

const MOBILE_WIDTH_QUERY = '(max-width: 767px)';
const PORTRAIT_QUERY = '(orientation: portrait)';

const readInitialIsMobilePortrait = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia(MOBILE_WIDTH_QUERY).matches &&
      window.matchMedia(PORTRAIT_QUERY).matches
    );
  } catch {
    return false;
  }
};

const OrientationLandscapePrompt: React.FC<OrientationLandscapePromptProps> = ({
  isEnglishCopy = false,
  locale,
}) => {
  const { t } = useTranslation(resolveFallbackAppLocale(isEnglishCopy, locale), 'common');
  const [dismissed, setDismissed] = useState(false);
  const [isMobilePortrait, setIsMobilePortrait] = useState<boolean>(readInitialIsMobilePortrait);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const widthMq = window.matchMedia(MOBILE_WIDTH_QUERY);
    const orientMq = window.matchMedia(PORTRAIT_QUERY);

    const update = (): void => {
      setIsMobilePortrait(widthMq.matches && orientMq.matches);
    };

    update();

    const subscribe = (mq: MediaQueryList): (() => void) => {
      try {
        mq.addEventListener('change', update);
        return () => mq.removeEventListener('change', update);
      } catch {
        mq.addListener(update);
        return () => mq.removeListener(update);
      }
    };

    const unsubWidth = subscribe(widthMq);
    const unsubOrient = subscribe(orientMq);

    return () => {
      unsubWidth();
      unsubOrient();
    };
  }, []);

  if (!isMobilePortrait || dismissed) return null;

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-[max(8px,env(safe-area-inset-top))] z-[60] flex justify-center px-3"
    >
      <div className="flex max-w-full items-center gap-2 rounded-full bg-slate-950/90 pl-4 text-sm text-white shadow-lg">
        <FaMobileAlt className="shrink-0 rotate-90" aria-hidden />
        <span>{t('orientation.title')}</span>
        <button
          type="button"
          aria-label={t('common.close')}
          className="pointer-events-auto grid h-11 w-11 shrink-0 place-items-center rounded-full"
          onClick={() => setDismissed(true)}
        >
          <FaTimes aria-hidden />
        </button>
      </div>
    </div>
  );
};

export default OrientationLandscapePrompt;
