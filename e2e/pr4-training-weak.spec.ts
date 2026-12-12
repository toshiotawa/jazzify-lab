import { expect, test, type Page } from '@playwright/test';
import { buildSilenceWavBuffer } from './fixtures/wavFixture';

interface QaState {
  readonly screen: string;
  readonly mountId: string | null;
  readonly mountCount: number;
  readonly phase: string;
  readonly runGeneration: number;
  readonly practiceMode: boolean;
  readonly audioContextState: AudioContextState | 'none';
  readonly isPlaying: boolean;
  readonly isPaused: boolean;
  readonly audioLoadCount: number;
  readonly audioFetchCount: number;
  readonly audioDecodeCount: number;
  readonly score: number;
  readonly elapsedSec: number;
  readonly isWeakReview: boolean;
  readonly weakReviewRemaining: number | null;
  readonly weakReviewTotal: number | null;
  readonly weakReviewCompleted: boolean;
  readonly weakItemCount: number;
  readonly lastTrainingAnswerLogsCount: number | null;
  readonly recordCounts: {
    readonly upsertTrainingScore: number;
  };
}

interface QaWindowApi {
  readonly forceClear: () => void;
  readonly answerCurrentQuestion: () => boolean;
  readonly seedWeakAnswers: () => void;
  readonly getState: () => QaState;
}

const readQaState = async (page: Page): Promise<QaState> => (
  page.evaluate(() => {
    const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
    if (!api) {
      throw new Error('window.__QA__ is not defined');
    }
    return api.getState();
  })
);

const waitForPhase = async (page: Page, expectedPhase: string): Promise<QaState> => {
  await page.waitForFunction(
    (phase) => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      return Boolean(api && api.getState().phase === phase);
    },
    expectedPhase,
    { timeout: 15_000 },
  );
  return readQaState(page);
};

const setupTrainingQaRoutes = async (page: Page): Promise<{ upsertCount: number; lastAnswerLogsCount: number | null }> => {
  await page.addInitScript(() => {
    (window as Window & { __QA_ALLOW_LOOPBACK_ROUTES__?: boolean }).__QA_ALLOW_LOOPBACK_ROUTES__ = true;
  });

  const tracker: { upsertCount: number; lastAnswerLogsCount: number | null } = {
    upsertCount: 0,
    lastAnswerLogsCount: null,
  };

  const trainingWav = buildSilenceWavBuffer(1.0);

  await page.route('**/__qa-audio/**', async (route) => {
    await route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Access-Control-Allow-Origin': '*',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
      body: trainingWav,
    });
  });

  await page.route('**/rest/v1/**', async (route) => {
    const request = route.request();
    const url = request.url();

    if (url.includes('/rest/v1/rpc/rpc_upsert_training_score')) {
      tracker.upsertCount += 1;
      const bodyText = request.postData();
      if (bodyText) {
        try {
          const parsed = JSON.parse(bodyText) as { p_answer_logs?: unknown };
          if (Array.isArray(parsed.p_answer_logs)) {
            tracker.lastAnswerLogsCount = parsed.p_answer_logs.length;
          }
        } catch {
          // ignore malformed body in mock
        }
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            best_score: 5,
            best_rank: 'A',
            is_new_best: tracker.upsertCount === 1,
          },
        ]),
      });
      return;
    }

    if (url.includes('/rest/v1/rpc/rpc_get_my_training_summary')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            training_id: 'qa-training-chord-1',
            best_score: 5,
            best_rank: 'A',
            rank_position: 1,
          },
        ]),
      });
      return;
    }

    if (url.includes('/rest/v1/rpc/grant_user_badges_for_event')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  await page.route('**/auth/v1/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: null }),
    });
  });

  return tracker;
};

test.describe('PR4 Training weak items & in-place weak review', () => {
  test('single question weak items list -> weak review in place -> complete overlay -> retry -> finish', async ({ page }) => {
    const tracker = await setupTrainingQaRoutes(page);
    await page.goto('/__qa/training-basic');

    const initial = await waitForPhase(page, 'playing');
    expect(initial.mountCount).toBe(1);

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.seedWeakAnswers();
      api?.forceClear();
    });

    await expect(page.getByText('Training Result')).toBeVisible();
    await expect(page.getByText('スコアを保存しました')).toBeVisible();
    await expect(page.getByTestId('training-weak-items')).toBeVisible();
    // 見出し「苦手な問題（3.1秒以上）」と明細の両方に一致しないよう完全一致で検索する
    await expect(page.getByText('5.4秒', { exact: true })).toBeVisible();
    await expect(page.getByText('(時間切れ)')).toBeVisible();
    await expect(page.getByText('4.2秒', { exact: true })).toBeVisible();
    await expect(page.getByText('3.1秒', { exact: true })).toBeVisible();
    await expect(page.getByText('苦手な問題（3.1秒以上）', { exact: true })).toBeVisible();
    await expect(page.getByText('2.8秒', { exact: true })).toHaveCount(0);

    const afterResult = await readQaState(page);
    expect(afterResult.weakItemCount).toBe(3);
    expect(afterResult.recordCounts.upsertTrainingScore).toBe(1);
    expect(tracker.upsertCount).toBe(1);
    expect(tracker.lastAnswerLogsCount).toBe(4);

    await page.getByRole('button', { name: '苦手な問題だけ再プレイ（3件）' }).click();
    const reviewPlaying = await waitForPhase(page, 'playing');
    expect(reviewPlaying.isWeakReview).toBe(true);
    expect(reviewPlaying.weakReviewTotal).toBe(3);
    expect(reviewPlaying.weakReviewRemaining).toBe(3);
    expect(reviewPlaying.mountId).toBe(initial.mountId);
    expect(reviewPlaying.mountCount).toBe(1);
    expect(reviewPlaying.audioLoadCount).toBe(initial.audioLoadCount);

    for (let step = 0; step < 3; step += 1) {
      const ok = await page.evaluate(() => {
        const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
        return api?.answerCurrentQuestion() ?? false;
      });
      expect(ok).toBe(true);
    }

    const completeOverlay = page.getByTestId('weak-review-complete-overlay');
    await expect(completeOverlay).toBeVisible();
    await expect(completeOverlay.getByText('復習完了！')).toBeVisible();
    await expect(completeOverlay.getByRole('button')).toHaveCount(2);
    await expect(completeOverlay.getByRole('button', { name: 'もう一度' })).toBeVisible();
    await expect(completeOverlay.getByRole('button', { name: '復習終了' })).toBeVisible();

    const afterReview = await readQaState(page);
    expect(afterReview.weakReviewCompleted).toBe(true);
    expect(afterReview.recordCounts.upsertTrainingScore).toBe(1);
    expect(tracker.upsertCount).toBe(1);

    await completeOverlay.getByRole('button', { name: 'もう一度' }).click();
    const reviewRetry = await waitForPhase(page, 'playing');
    expect(reviewRetry.runGeneration).toBe(reviewPlaying.runGeneration + 1);
    expect(reviewRetry.audioLoadCount).toBe(initial.audioLoadCount);

    for (let step = 0; step < 3; step += 1) {
      await page.evaluate(() => {
        const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
        api?.answerCurrentQuestion();
      });
    }
    await expect(completeOverlay).toBeVisible();
    await completeOverlay.getByRole('button', { name: '復習終了' }).click();
    await expect(page.getByTestId('qa-harness-home')).toHaveText('qa.harnessHome screen=home');
  });

  test('progression key aggregation shows Key of Bb and Key of F and replays all 6 chords', async ({ page }) => {
    const tracker = await setupTrainingQaRoutes(page);
    await page.goto('/__qa/training-progression');

    await waitForPhase(page, 'playing');
    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.seedWeakAnswers();
      api?.forceClear();
    });

    await expect(page.getByTestId('training-weak-items')).toBeVisible();
    await expect(page.getByText('Key of Bb')).toBeVisible();
    await expect(page.getByText('5.2秒')).toBeVisible();
    await expect(page.getByText('Key of F')).toBeVisible();
    await expect(page.getByText('3.6秒')).toBeVisible();
    await expect(page.getByText('Key of C')).toHaveCount(0);
    expect(tracker.upsertCount).toBe(1);

    await page.getByRole('button', { name: '苦手な問題だけ再プレイ（2件）' }).click();
    const reviewPlaying = await waitForPhase(page, 'playing');
    expect(reviewPlaying.isWeakReview).toBe(true);
    expect(reviewPlaying.weakReviewTotal).toBe(2);

    for (let step = 0; step < 6; step += 1) {
      const ok = await page.evaluate(() => {
        const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
        return api?.answerCurrentQuestion() ?? false;
      });
      expect(ok).toBe(true);
    }

    const completeOverlay = page.getByTestId('weak-review-complete-overlay');
    await expect(completeOverlay).toBeVisible();
    expect(tracker.upsertCount).toBe(1);
  });
});
