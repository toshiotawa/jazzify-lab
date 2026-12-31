import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_HOME_PATH,
  appHomePath,
  LIBRARY_HOME_PATH,
  LESSON_HOME_PATH,
  guestAuthHref,
  isGuestShellPath,
  prefersLessonHome,
  resolveInJapan,
  showsLessonTab,
} from '@/utils/appShell';

describe('appShell', () => {
  it('uses Japan only when the country is Japan', () => {
    expect(resolveInJapan('JP')).toBe(true);
    expect(resolveInJapan('US')).toBe(false);
    expect(resolveInJapan(null)).toBeNull();
  });

  it('opens lessons for Japan Japanese and library otherwise', () => {
    expect(prefersLessonHome({ locale: 'ja', inJapan: true })).toBe(true);
    expect(prefersLessonHome({ locale: 'en', inJapan: true })).toBe(false);
    expect(prefersLessonHome({ locale: 'ja', inJapan: false })).toBe(false);
    expect(prefersLessonHome({ locale: 'ja', inJapan: null })).toBe(true);
    expect(appHomePath({ locale: 'ja', inJapan: true })).toBe(LESSON_HOME_PATH);
    expect(appHomePath({ locale: 'en', inJapan: false })).toBe(LIBRARY_HOME_PATH);
    expect(ACCOUNT_HOME_PATH).toBe('/main/account');
  });

  it('shows the lesson tab for Japan Japanese or lesson access', () => {
    expect(showsLessonTab({ locale: 'ja', inJapan: true, hasLessonAccess: false })).toBe(true);
    expect(showsLessonTab({ locale: 'en', inJapan: true, hasLessonAccess: false })).toBe(false);
    expect(showsLessonTab({ locale: 'en', inJapan: false, hasLessonAccess: true })).toBe(true);
  });

  it('sends guest login to the pre-login shell', () => {
    expect(isGuestShellPath('/main/coaching')).toBe(true);
    expect(isGuestShellPath('/main/account')).toBe(true);
    expect(isGuestShellPath('/main/play/phrases')).toBe(false);
    expect(guestAuthHref('login', LESSON_HOME_PATH)).toBe('/main/coaching?auth=login');
    expect(guestAuthHref('login', LIBRARY_HOME_PATH, '/main/play/phrases/02')).toBe(
      '/main/play/phrases?auth=login&redirect=%2Fmain%2Fplay%2Fphrases%2F02',
    );
  });
});
