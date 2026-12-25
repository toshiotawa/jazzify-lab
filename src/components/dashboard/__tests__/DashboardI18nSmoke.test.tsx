import { Component, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '../Dashboard';
import DefenseGuidanceSection from '../DefenseGuidanceSection';
import { useAuthStore } from '@/stores/authStore';
import { useUserStatsStore } from '@/stores/userStatsStore';
import { loadI18nNamespace, translate, type I18nNamespace } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import type { PlayMapBlock, PlayMapNode } from '@/platform/supabasePlayMap';

/**
 * 8-locale render smoke test for the logged-in Dashboard (/main/dashboard).
 *
 * Guards against:
 *  - hook-order crashes on the loading -> loaded async transition (the production
 *    DefenseGuidanceSection crash), via a real ErrorBoundary around the tree;
 *  - English / Japanese fallback leaks in the default dashboard cards for the six
 *    localized locales, using the real catalogs under src/i18n/catalogs/*.
 */

const LOCALES: readonly AppLocale[] = ['ja', 'en', 'de', 'fr', 'ko', 'zh-Hant', 'it', 'es'];
const LOCALIZED_LOCALES: ReadonlySet<AppLocale> = new Set<AppLocale>(['de', 'fr', 'ko', 'zh-Hant', 'it', 'es']);
const NAMESPACES: readonly I18nNamespace[] = ['common', 'dashboard', 'game', 'community', 'coaching'];

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

const deferred = <T,>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const gates = vi.hoisted(() => ({
  current: null as null | {
    notice: { promise: Promise<unknown> };
    banner: { promise: Promise<unknown> };
    playMap: { promise: Promise<unknown> };
  },
}));

vi.mock('@/platform/supabaseDashboardNotices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/supabaseDashboardNotices')>();
  return {
    ...actual,
    // Seeded default English row, as returned to every non-Japanese locale.
    fetchPublishedDashboardNotice: vi.fn(async (_platform: string, locale: 'ja' | 'en') => {
      await gates.current?.notice.promise;
      const ja = locale === 'ja';
      return {
        id: 'notice-1',
        platform: 'web',
        locale,
        title: ja ? 'アカウント設定' : 'Account settings',
        body: ja ? 'プロフィールやプラン、通知設定はアカウント画面から変更できます。' : 'Update your profile, plan, and notification preferences from Account.',
        action_label: ja ? 'アカウントへ →' : 'Go to Account →',
        action_kind: 'tab',
        action_target: 'account',
        is_published: true,
        sort_order: 0,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };
    }),
  };
});

vi.mock('@/platform/supabaseCoachingHub', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/supabaseCoachingHub')>();
  return {
    ...actual,
    fetchCoachingDashboardBanner: vi.fn(async (_platform: string, locale: 'ja' | 'en') => {
      await gates.current?.banner.promise;
      const ja = locale === 'ja';
      return {
        id: 'banner-1',
        platform: 'web',
        locale,
        audience_state: 'unsubscribed',
        badge_text: ja ? '個別コーチング' : 'Personal coaching',
        title: ja ? 'パーソナルコーチングで毎日の練習を' : 'Daily guidance from your coach',
        body: ja ? '今日やることを指示します。詳細とお申し込みはこちら。' : 'Know exactly what to practice today. See plans and apply on the web.',
        action_label: ja ? '詳細を見る →' : 'Learn more →',
        action_target: '/main/coaching',
        is_published: true,
      };
    }),
  };
});

vi.mock('@/platform/supabaseCoaching', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/supabaseCoaching')>();
  return {
    ...actual,
    fetchOwnCoachingEntitlementState: vi.fn(async () => ({ failed: false, entitlementState: null })),
  };
});

const playMapBlock: PlayMapBlock = {
  id: 'block-1',
  mode: 'defense',
  tier: 'advanced',
  blockKey: 'floor-1',
  label: '第1階層',
  labelEn: 'Floor 1',
  sortOrder: 0,
};

const tutorialNode: PlayMapNode = {
  id: 'node-tutorial',
  blockId: 'block-1',
  sortOrder: 0,
  nodeKind: 'tutorial',
  survivalMapCategory: null,
  survivalStageNumber: null,
  defenseStageId: null,
  lessonId: null,
  title: '入力設定',
  titleEn: 'Input setup',
  requiredRank: 'C' as PlayMapNode['requiredRank'],
  difficultyLevel: null,
  tutorialKey: 'defense_input_setup',
};

const stageNode: PlayMapNode = {
  ...tutorialNode,
  id: 'node-stage-1',
  sortOrder: 1,
  nodeKind: 'stage',
  title: 'ステージ1',
  titleEn: 'Stage 1',
  tutorialKey: null,
};

vi.mock('@/platform/supabasePlayMap', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/supabasePlayMap')>();
  return {
    ...actual,
    fetchPlayMapBlocks: vi.fn(async () => {
      await gates.current?.playMap.promise;
      return [playMapBlock];
    }),
    // Tutorial cleared, stage not cleared -> "next stage" guidance for a free user.
    fetchPlayMapNodes: vi.fn(async () => {
      await gates.current?.playMap.promise;
      return [tutorialNode, stageNode];
    }),
    fetchPlayMapNodeClears: vi.fn(async () => {
      await gates.current?.playMap.promise;
      return [{
        nodeId: 'node-tutorial',
        bestTimeSec: null,
        bestRank: null,
        bestSurviveSec: null,
        bestStarRank: null,
        bestEndlessEnemiesDefeated: null,
        clearCount: 1,
      }];
    }),
  };
});

vi.mock('@/utils/billingStatusClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/billingStatusClient')>();
  return {
    ...actual,
    fetchBillingStatusPayload: vi.fn(async () => null),
    refreshBillingStatusPayload: vi.fn(async () => null),
  };
});

vi.mock('@/utils/todayTrainingStreak', () => ({
  loadTodayTrainingStreakUpdated: vi.fn(async () => false),
}));

vi.mock('@/platform/supabaseAnnouncements', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/supabaseAnnouncements')>();
  return { ...actual, fetchActiveAnnouncements: vi.fn(async () => []) };
});

vi.mock('@/platform/supabasePlayerXp', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/supabasePlayerXp')>();
  return {
    ...actual,
    fetchPlayerLevelState: vi.fn(async () => ({
      playerLevel: 1,
      playerXp: 0,
      currentLevelXp: 0,
      nextLevelXp: 100,
    })),
  };
});

vi.mock('@/platform/supabaseBadges', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/supabaseBadges')>();
  return { ...actual, fetchUserBadges: vi.fn(async () => []) };
});

vi.mock('@/platform/supabaseDiscord', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/platform/supabaseDiscord')>();
  return {
    ...actual,
    fetchMyDiscordAccess: vi.fn(async () => false),
    fetchMyDiscordMembership: vi.fn(async () => null),
  };
});

class TestErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return <div data-testid="smoke-error-boundary">{this.state.error.message}</div>;
    }
    return this.props.children;
  }
}

const setProfileLocale = (locale: AppLocale): void => {
  useAuthStore.setState({
    session: { access_token: 'smoke-token', user: { id: 'smoke-user' } } as never,
    profile: {
      id: 'smoke-user',
      nickname: 'Smoke Tester',
      rank: 'free',
      level: 1,
      xp: 0,
      isAdmin: false,
      preferred_locale: locale,
      country: locale === 'ja' ? 'JP' : 'US',
    } as never,
  });
};

const catalog = async (locale: AppLocale, ns: I18nNamespace): Promise<Record<string, string>> =>
  (await import(/* @vite-ignore */ '/src/i18n/catalogs/' + locale + '/' + ns + '.json')).default as Record<string, string>;

const JAPANESE_LEAKS = ['月額', '/月', 'アカウント設定', 'アカウントへ', '今日の練習', '次におすすめ', 'フレーズディフェンスを続ける', 'フリー', 'お知らせ', 'プレミアムにアップグレード'];

let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  useUserStatsStore.setState({
    stats: { lessonCompletedCount: 3, defenseClearCount: 2, trainingGoalClearCount: 1 } as never,
    loading: false,
    fetchStats: vi.fn(async () => {}),
  } as never);
});

afterEach(() => {
  cleanup();
  consoleErrorSpy.mockRestore();
  gates.current = null;
  window.history.replaceState(null, '', '/');
});

const expectNoCrash = (): void => {
  expect(screen.queryByTestId('smoke-error-boundary')).toBeNull();
  const hookErrors = consoleErrorSpy.mock.calls
    .map((args) => args.map(String).join(' '))
    .filter((msg) => /Rendered more hooks|Rendered fewer hooks|change in the order of Hooks|ErrorBoundary caught/i.test(msg));
  expect(hookErrors).toEqual([]);
};

describe('Dashboard 8-locale render smoke test', () => {
  for (const locale of LOCALES) {
    it('renders /main/dashboard in "' + locale + '" through loading -> loaded without crashes or leaks', async () => {
      for (const ns of NAMESPACES) {
        await loadI18nNamespace(locale, ns);
      }
      setProfileLocale(locale);

      const notice = deferred<void>();
      const banner = deferred<void>();
      const playMap = deferred<void>();
      gates.current = { notice, banner, playMap };

      render(
        <MemoryRouter initialEntries={['/main/dashboard']}>
          <TestErrorBoundary>
            <Dashboard />
          </TestErrorBoundary>
        </MemoryRouter>,
      );

      // Loading phase: async sections render nothing yet, Dashboard shell is present.
      const [dashCatalog, commonCatalog, gameCatalog] = await Promise.all([
        catalog(locale, 'dashboard'),
        catalog(locale, 'common'),
        catalog(locale, 'game'),
      ]);
      expect(await screen.findByText(commonCatalog['dashboard.announcementsTitle'])).toBeTruthy();
      expect(screen.queryByText(dashCatalog['notice.accountSettingsTitle'])).toBeNull();
      expectNoCrash();

      // Resolve async data -> loaded phase (the transition that crashed in production).
      await act(async () => {
        notice.resolve();
        banner.resolve();
        playMap.resolve();
      });

      const noticeTitle = dashCatalog['notice.accountSettingsTitle'];
      const coachingTitle = dashCatalog['coachingBanner.unsubscribedTitle'];
      const guidanceTitle = dashCatalog['guidance.recommendedNext'];
      const continueLabel = gameCatalog['guidance.continueDefense'];
      const planLabel = commonCatalog['membership.free'];

      await waitFor(() => {
        expect(screen.getByText(noticeTitle)).toBeTruthy();
        expect(screen.getByText(coachingTitle)).toBeTruthy();
        expect(screen.getByText(guidanceTitle)).toBeTruthy();
        expect(screen.getByText(continueLabel)).toBeTruthy();
      });
      // Let catalog loads / billing timers settle and re-render.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expectNoCrash();

      const text = document.body.textContent ?? '';
      expect(text).toContain(dashCatalog['notice.accountSettingsAction']);
      expect(screen.getByText(planLabel)).toBeTruthy();

      if (LOCALIZED_LOCALES.has(locale)) {
        const enDash = await catalog('en', 'dashboard');
        const enGame = await catalog('en', 'game');
        const enCommon = await catalog('en', 'common');
        const englishCandidates = [
          enDash['notice.accountSettingsTitle'],
          enDash['notice.accountSettingsAction'],
          enDash['coachingBanner.unsubscribedTitle'],
          enDash['coachingBanner.subscribedTitle'],
          enDash['guidance.recommendedNext'],
          enGame['guidance.continueDefense'],
          enCommon['dashboard.announcementsTitle'],
          enCommon['membership.free'],
          "Open today's practice",
        ];
        // Catalog values for these cards are translated in all six locales, so a value
        // equal to English means the catalog entry itself regressed to English.
        const mustDifferFromEnglish: [string, string][] = [
          [noticeTitle, enDash['notice.accountSettingsTitle']],
          [dashCatalog['notice.accountSettingsAction'], enDash['notice.accountSettingsAction']],
          [coachingTitle, enDash['coachingBanner.unsubscribedTitle']],
          [guidanceTitle, enDash['guidance.recommendedNext']],
          [continueLabel, enGame['guidance.continueDefense']],
          [commonCatalog['dashboard.announcementsTitle'], enCommon['dashboard.announcementsTitle']],
        ];
        // German legitimately uses "Free" for the free plan label.
        if (!(locale === 'de' && planLabel === 'Free')) {
          mustDifferFromEnglish.push([planLabel, enCommon['membership.free']]);
        }
        for (const [localized, english] of mustDifferFromEnglish) {
          expect(localized, locale + ': catalog value still English "' + english + '"').not.toBe(english);
        }
        for (const english of [...englishCandidates, 'Next up:']) {
          if (!english) continue;
          if (locale === 'de' && english === 'Free') continue;
          expect(text, locale + ': English leak "' + english + '"').not.toContain(english);
        }
        for (const ja of JAPANESE_LEAKS) {
          expect(text, locale + ': Japanese leak "' + ja + '"').not.toContain(ja);
        }
        // Catalog values themselves must not be raw keys or English fallbacks.
        expect(noticeTitle).not.toBe('notice.accountSettingsTitle');
        expect(translate(locale, 'dashboard', 'notice.accountSettingsTitle')).toBe(noticeTitle);
      }
    });
  }

  for (const locale of LOCALES) {
    it('renders DefenseGuidanceSection alone in "' + locale + '" across loading -> loaded', async () => {
      await loadI18nNamespace(locale, 'dashboard');
      await loadI18nNamespace(locale, 'game');
      setProfileLocale(locale);
      const playMap = deferred<void>();
      gates.current = { notice: deferred<void>(), banner: deferred<void>(), playMap };

      const { container } = render(
        <MemoryRouter initialEntries={['/main/dashboard']}>
          <TestErrorBoundary>
            <DefenseGuidanceSection />
          </TestErrorBoundary>
        </MemoryRouter>,
      );
      expect(container.querySelector('button')).toBeNull();
      expectNoCrash();

      await act(async () => {
        playMap.resolve();
      });
      const gameCatalog = await catalog(locale, 'game');
      const dashCatalog = await catalog(locale, 'dashboard');
      await waitFor(() => {
        expect(screen.getByText(gameCatalog['guidance.continueDefense'])).toBeTruthy();
      });
      expect(screen.getByText(dashCatalog['guidance.recommendedNext'])).toBeTruthy();
      expectNoCrash();
      if (LOCALIZED_LOCALES.has(locale)) {
        const text = container.textContent ?? '';
        expect(text).not.toContain('Continue Phrase Defense');
        expect(text).not.toContain('Recommended next step');
        expect(text).not.toContain('Next up:');
      }
    });
  }
});
