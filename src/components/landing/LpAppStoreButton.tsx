import React from 'react';
import { buildAppStoreCampaignUrlFromFirstTouch } from '@/utils/analytics/appStoreCampaignUrl';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import type { AppLocale } from '@/i18n/locales';

const APPLE_LOGO_PATH =
  'M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z';

const BADGE_KICKER: Record<AppLocale, string> = {
  ja: 'ダウンロード',
  en: 'Download on the',
  de: 'Laden im',
  fr: 'Télécharger dans l’',
  ko: '다운로드',
  'zh-Hant': '下載請至',
  it: 'Scarica su',
  es: 'Descargar en',
};

const AppleLogoIcon: React.FC<{ size: 'sm' | 'md' }> = ({ size }) => (
  <svg
    width={size === 'md' ? 22 : 18}
    height={size === 'md' ? 22 : 18}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={size === 'md' ? 'h-[22px] w-[22px] shrink-0' : 'h-[18px] w-[18px] shrink-0'}
  >
    <path d={APPLE_LOGO_PATH} />
  </svg>
);

interface LpAppStoreButtonProps {
  label: string;
  ariaLabel: string;
  className?: string;
  size?: 'sm' | 'md';
  /** Kept for call-site compatibility. The badge uses the same App Store look in both cases. */
  emphasis?: 'primary' | 'secondary';
}

const SIZE_CLASSES: Record<NonNullable<LpAppStoreButtonProps['size']>, string> = {
  sm: 'min-h-[2.6rem] px-3 py-1.5',
  md: 'min-h-[3.15rem] px-4 py-2',
};

export const LpAppStoreButton: React.FC<LpAppStoreButtonProps> = ({
  label,
  ariaLabel,
  className = '',
  size = 'sm',
}) => {
  const locale = resolveAudienceLocale();
  const href = buildAppStoreCampaignUrlFromFirstTouch(undefined, locale);
  const kicker = BADGE_KICKER[locale];

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel || label}
      className={`inline-flex items-center justify-center gap-2 rounded-[0.7rem] border border-white/20 bg-black text-white no-underline shadow-[0_8px_20px_rgba(0,0,0,0.28)] transition hover:-translate-y-px hover:border-white/40 hover:text-white focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-amber-400 ${SIZE_CLASSES[size]} ${className}`.trim()}
    >
      <AppleLogoIcon size={size} />
      <span className="flex flex-col items-start leading-none">
        <span className="text-[0.62rem] font-semibold tracking-wide opacity-90">{kicker}</span>
        <span className={`font-bold tracking-tight ${size === 'md' ? 'text-[1.2rem]' : 'text-[1.05rem]'}`}>
          App Store
        </span>
      </span>
    </a>
  );
};
