import type { AppLocale } from '@/i18n/locales';
import type { LandingCopy } from '@/components/landing/landingCopy';
import {
  COPY_DE,
  DE_JAPAN_COACHING,
} from '@/components/landing/copy/de';
import {
  COPY_FR,
  FR_JAPAN_COACHING,
} from '@/components/landing/copy/fr';
import {
  COPY_KO,
  KO_JAPAN_COACHING,
} from '@/components/landing/copy/ko';
import {
  COPY_ES,
  ES_JAPAN_COACHING,
} from '@/components/landing/copy/es';
import {
  COPY_ZH_HANT,
  ZH_HANT_JAPAN_COACHING,
} from '@/components/landing/copy/zh-Hant';
import {
  COPY_IT,
  IT_JAPAN_COACHING,
} from '@/components/landing/copy/it';

export interface LocaleCoachingLines {
  readonly seo: string;
  readonly solution: string;
}

export interface LocaleLandingPack {
  readonly copy: LandingCopy;
  readonly japanCoaching: LocaleCoachingLines;
}

export const LANDING_COPY_BY_LOCALE: Partial<Record<AppLocale, LocaleLandingPack>> = {
  de: {
    copy: COPY_DE,
    japanCoaching: DE_JAPAN_COACHING,
  },
  fr: {
    copy: COPY_FR,
    japanCoaching: FR_JAPAN_COACHING,
  },
  ko: {
    copy: COPY_KO,
    japanCoaching: KO_JAPAN_COACHING,
  },
  'zh-Hant': {
    copy: COPY_ZH_HANT,
    japanCoaching: ZH_HANT_JAPAN_COACHING,
  },
  it: {
    copy: COPY_IT,
    japanCoaching: IT_JAPAN_COACHING,
  },
  es: {
    copy: COPY_ES,
    japanCoaching: ES_JAPAN_COACHING,
  },
};