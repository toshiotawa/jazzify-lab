import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import type { Profile } from '@/types';

const COUNTRY_TIMEZONE: Readonly<Record<string, string>> = {
  JP: 'Asia/Tokyo',
  US: 'America/New_York',
  GB: 'Europe/London',
  AU: 'Australia/Sydney',
  KR: 'Asia/Seoul',
  TW: 'Asia/Taipei',
  DE: 'Europe/Berlin',
  FR: 'Europe/Paris',
};

export const TIMEZONE_OPTIONS: readonly {
  value: string;
  labelJa: string;
  labelEn: string;
  labels: Readonly<Record<AppLocale, string>>;
}[] = [
  {
    value: 'Asia/Tokyo',
    labelJa: '日本 (Asia/Tokyo)',
    labelEn: 'Japan (Asia/Tokyo)',
    labels: {
      ja: '日本 (Asia/Tokyo)',
      en: 'Japan (Asia/Tokyo)',
      de: 'Japan (Asia/Tokyo)',
      fr: 'Japon (Asia/Tokyo)',
      ko: '일본 (Asia/Tokyo)',
      'zh-Hant': '日本 (Asia/Tokyo)',
      it: 'Giappone (Asia/Tokyo)',
      es: 'Japón (Asia/Tokyo)',
    },
  },
  {
    value: 'America/New_York',
    labelJa: '米国東部 (America/New_York)',
    labelEn: 'US Eastern (America/New_York)',
    labels: {
      ja: '米国東部 (America/New_York)',
      en: 'US Eastern (America/New_York)',
      de: 'USA Ostküste (America/New_York)',
      fr: 'États-Unis Est (America/New_York)',
      ko: '미국 동부 (America/New_York)',
      'zh-Hant': '美國東部 (America/New_York)',
      it: 'USA Est (America/New_York)',
      es: 'EE. UU. Este (America/New_York)',
    },
  },
  {
    value: 'America/Los_Angeles',
    labelJa: '米国西部 (America/Los_Angeles)',
    labelEn: 'US Pacific (America/Los_Angeles)',
    labels: {
      ja: '米国西部 (America/Los_Angeles)',
      en: 'US Pacific (America/Los_Angeles)',
      de: 'USA Westküste (America/Los_Angeles)',
      fr: 'États-Unis Ouest (America/Los_Angeles)',
      ko: '미국 서부 (America/Los_Angeles)',
      'zh-Hant': '美國西部 (America/Los_Angeles)',
      it: 'USA Ovest (America/Los_Angeles)',
      es: 'EE. UU. Oeste (America/Los_Angeles)',
    },
  },
  {
    value: 'Europe/London',
    labelJa: '英国 (Europe/London)',
    labelEn: 'UK (Europe/London)',
    labels: {
      ja: '英国 (Europe/London)',
      en: 'UK (Europe/London)',
      de: 'Vereinigtes Königreich (Europe/London)',
      fr: 'Royaume-Uni (Europe/London)',
      ko: '영국 (Europe/London)',
      'zh-Hant': '英國 (Europe/London)',
      it: 'Regno Unito (Europe/London)',
      es: 'Reino Unido (Europe/London)',
    },
  },
  {
    value: 'Europe/Berlin',
    labelJa: 'ドイツ (Europe/Berlin)',
    labelEn: 'Germany (Europe/Berlin)',
    labels: {
      ja: 'ドイツ (Europe/Berlin)',
      en: 'Germany (Europe/Berlin)',
      de: 'Deutschland (Europe/Berlin)',
      fr: 'Allemagne (Europe/Berlin)',
      ko: '독일 (Europe/Berlin)',
      'zh-Hant': '德國 (Europe/Berlin)',
      it: 'Germania (Europe/Berlin)',
      es: 'Alemania (Europe/Berlin)',
    },
  },
  {
    value: 'Australia/Sydney',
    labelJa: 'オーストラリア (Australia/Sydney)',
    labelEn: 'Australia (Australia/Sydney)',
    labels: {
      ja: 'オーストラリア (Australia/Sydney)',
      en: 'Australia (Australia/Sydney)',
      de: 'Australien (Australia/Sydney)',
      fr: 'Australie (Australia/Sydney)',
      ko: '호주 (Australia/Sydney)',
      'zh-Hant': '澳洲 (Australia/Sydney)',
      it: 'Australia (Australia/Sydney)',
      es: 'Australia (Australia/Sydney)',
    },
  },
  {
    value: 'Asia/Seoul',
    labelJa: '韓国 (Asia/Seoul)',
    labelEn: 'Korea (Asia/Seoul)',
    labels: {
      ja: '韓国 (Asia/Seoul)',
      en: 'Korea (Asia/Seoul)',
      de: 'Korea (Asia/Seoul)',
      fr: 'Corée (Asia/Seoul)',
      ko: '한국 (Asia/Seoul)',
      'zh-Hant': '韓國 (Asia/Seoul)',
      it: 'Corea (Asia/Seoul)',
      es: 'Corea (Asia/Seoul)',
    },
  },
  {
    value: 'Asia/Taipei',
    labelJa: '台湾 (Asia/Taipei)',
    labelEn: 'Taiwan (Asia/Taipei)',
    labels: {
      ja: '台湾 (Asia/Taipei)',
      en: 'Taiwan (Asia/Taipei)',
      de: 'Taiwan (Asia/Taipei)',
      fr: 'Taïwan (Asia/Taipei)',
      ko: '대만 (Asia/Taipei)',
      'zh-Hant': '台灣 (Asia/Taipei)',
      it: 'Taiwan (Asia/Taipei)',
      es: 'Taiwán (Asia/Taipei)',
    },
  },
];

const dateKeyFormatterCache = new Map<string, Intl.DateTimeFormat>();

const getDateKeyFormatter = (timezone: string): Intl.DateTimeFormat => {
  const cached = dateKeyFormatterCache.get(timezone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  dateKeyFormatterCache.set(timezone, formatter);
  return formatter;
};

export const countryToTimezone = (country: string | null | undefined): string | null => {
  if (!country) return null;
  return COUNTRY_TIMEZONE[country.toUpperCase()] ?? null;
};

export const detectBrowserTimezone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Tokyo';
  } catch {
    return 'Asia/Tokyo';
  }
};

export const resolveUserTimezone = (profile: Pick<Profile, 'timezone' | 'country'> | null | undefined): string => (
  profile?.timezone?.trim()
  || countryToTimezone(profile?.country)
  || detectBrowserTimezone()
);

export const getLocalDateKey = (date: Date, timezone: string): string => (
  getDateKeyFormatter(timezone).format(date)
);

export interface WeekDayCell {
  readonly key: string;
  readonly dayOfMonth: number;
  readonly weekdayIndex: number;
}

const parseDateKey = (key: string): Date => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

const formatDateKeyFromUtc = (date: Date): string => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const addUtcDays = (date: Date, days: number): Date => {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
};

export const getSundayStartWeek = (todayKey: string): readonly WeekDayCell[] => {
  const today = parseDateKey(todayKey);
  const weekdayIndex = today.getUTCDay();
  const sunday = addUtcDays(today, -weekdayIndex);
  const cells: WeekDayCell[] = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addUtcDays(sunday, i);
    cells.push({
      key: formatDateKeyFromUtc(date),
      dayOfMonth: date.getUTCDate(),
      weekdayIndex: i,
    });
  }
  return cells;
};

export const countActiveDaysInWeek = (
  week: readonly WeekDayCell[],
  activeDays: ReadonlySet<string>,
): number => {
  let count = 0;
  for (const cell of week) {
    if (activeDays.has(cell.key)) count += 1;
  }
  return count;
};

export const isTodayTrainingStreakUpdated = (
  activeDays: ReadonlySet<string>,
  todayKey: string,
): boolean => activeDays.has(todayKey);

export const computeStreak = (
  activeDays: ReadonlySet<string>,
  todayKey: string,
): number => {
  let streak = 0;
  let cursor = parseDateKey(todayKey);
  if (!activeDays.has(todayKey)) {
    cursor = addUtcDays(cursor, -1);
  }
  while (activeDays.has(formatDateKeyFromUtc(cursor))) {
    streak += 1;
    cursor = addUtcDays(cursor, -1);
  }
  return streak;
};

export interface CalendarDayCell {
  readonly key: string | null;
  readonly dayOfMonth: number | null;
}

export const buildMonthCalendar = (monthKey: string): readonly (readonly CalendarDayCell[])[] => {
  const [yearRaw, monthRaw] = monthKey.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const lastDay = new Date(Date.UTC(year, month, 0));
  const startOffset = firstDay.getUTCDay();
  const daysInMonth = lastDay.getUTCDate();

  const weeks: CalendarDayCell[][] = [];
  let currentWeek: CalendarDayCell[] = [];

  for (let i = 0; i < startOffset; i += 1) {
    currentWeek.push({ key: null, dayOfMonth: null });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${yearRaw}-${monthRaw}-${String(day).padStart(2, '0')}`;
    currentWeek.push({ key, dayOfMonth: day });
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }

  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) {
      currentWeek.push({ key: null, dayOfMonth: null });
    }
    weeks.push(currentWeek);
  }

  return weeks;
};

export const getMonthRange = (monthKey: string): { from: string; to: string } => {
  const [yearRaw, monthRaw] = monthKey.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthPadded = String(month).padStart(2, '0');
  return {
    from: `${yearRaw}-${monthPadded}-01`,
    to: `${yearRaw}-${monthPadded}-${String(lastDay).padStart(2, '0')}`,
  };
};

const WEEKDAY_LABELS_BY_LOCALE: Readonly<Record<AppLocale, readonly string[]>> = {
  ja: ['日', '月', '火', '水', '木', '金', '土'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  de: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
  fr: ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
  ko: ['일', '월', '화', '수', '목', '금', '토'],
  'zh-Hant': ['日', '一', '二', '三', '四', '五', '六'],
  it: ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'],
  es: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
};

export const getWeekdayLabels = (isEnglishOrLocale: boolean | AppLocale): readonly string[] => {
  const locale: AppLocale = typeof isEnglishOrLocale === 'boolean'
    ? resolveFallbackAppLocale(isEnglishOrLocale)
    : isEnglishOrLocale;
  return WEEKDAY_LABELS_BY_LOCALE[locale];
};

export const computeWeeklyGoalPercent = (activeDaysThisWeek: number, weeklyTarget = 3): number => (
  Math.min(100, Math.round((activeDaysThisWeek / weeklyTarget) * 100))
);
