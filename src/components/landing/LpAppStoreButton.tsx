import React from 'react';
import { buildAppStoreCampaignUrlFromFirstTouch } from '@/utils/analytics/appStoreCampaignUrl';
import { resolveAudienceLocale } from '@/utils/globalAudience';

const AppleLogoIcon: React.FC = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className="w-4 h-4"
  >
    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
  </svg>
);

interface LpAppStoreButtonProps {
  label: string;
  ariaLabel: string;
  className?: string;
  size?: 'sm' | 'md';
  /** primary = 金ボタン（iOS向け主CTA）、secondary = outline */
  emphasis?: 'primary' | 'secondary';
}

const SIZE_CLASSES: Record<NonNullable<LpAppStoreButtonProps['size']>, string> = {
  sm: 'px-5 py-2.5 text-sm gap-2',
  md: 'px-8 py-4 text-lg gap-2',
};

const EMPHASIS_CLASSES: Record<NonNullable<LpAppStoreButtonProps['emphasis']>, string> = {
  primary: 'lp-btn-gold',
  secondary: 'lp-btn-outline',
};

export const LpAppStoreButton: React.FC<LpAppStoreButtonProps> = ({
  label,
  ariaLabel,
  className = '',
  size = 'sm',
  emphasis = 'secondary',
}) => {
  const href = buildAppStoreCampaignUrlFromFirstTouch(undefined, resolveAudienceLocale());

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
      className={`${EMPHASIS_CLASSES[emphasis]} ${SIZE_CLASSES[size]} ${className}`.trim()}
    >
      <AppleLogoIcon />
      <span>{label}</span>
    </a>
  );
};
