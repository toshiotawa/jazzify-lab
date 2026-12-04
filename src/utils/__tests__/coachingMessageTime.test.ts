import { formatCoachingMessageTimestamp } from '@/utils/coachingMessageTime';

describe('formatCoachingMessageTimestamp', () => {
  it('formats the instant in the user timezone', () => {
    const iso = '2026-12-04T03:05:00.000Z';
    expect(formatCoachingMessageTimestamp(iso, 'Asia/Tokyo')).toBe('2026/12/04 12:05');
    expect(formatCoachingMessageTimestamp(iso, 'America/New_York')).toBe('2026/12/03 22:05');
  });

  it('returns an empty string for an invalid timestamp', () => {
    expect(formatCoachingMessageTimestamp('not-a-date', 'Asia/Tokyo')).toBe('');
  });

  it('falls back to Tokyo when the timezone is invalid', () => {
    expect(formatCoachingMessageTimestamp('2026-12-04T03:05:00.000Z', 'Not/AZone')).toBe(
      '2026/12/04 12:05',
    );
  });
});
