const FALLBACK_TIMEZONE = 'Asia/Tokyo';

const partValue = (
  parts: readonly Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): string => parts.find((part) => part.type === type)?.value ?? '';

const formatInTimezone = (date: Date, timezone: string): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const year = partValue(parts, 'year');
  const month = partValue(parts, 'month');
  const day = partValue(parts, 'day');
  const hour = partValue(parts, 'hour');
  const minute = partValue(parts, 'minute');
  return `${year}/${month}/${day} ${hour}:${minute}`;
};

/** コーチングメッセージの日付と時刻。ユーザーの表示タイムゾーン基準。 */
export const formatCoachingMessageTimestamp = (iso: string, timezone: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const zone = timezone.trim() || FALLBACK_TIMEZONE;
  try {
    return formatInTimezone(date, zone);
  } catch {
    return formatInTimezone(date, FALLBACK_TIMEZONE);
  }
};
