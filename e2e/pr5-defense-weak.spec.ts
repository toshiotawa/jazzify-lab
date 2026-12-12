import { expect, test, type Page } from '@playwright/test';
import { buildSilenceWavBuffer } from './fixtures/wavFixture';

interface QaState {
  readonly screen: string;
  readonly mountId: string | null;
  readonly mountCount: number;
  readonly phase: string;
  readonly runGeneration: number;
  readonly practiceMode: boolean;
  readonly audioLoadCount: number;
  readonly audioFetchCount: number;
  readonly audioDecodeCount: number;
  readonly playerHp: number;
  readonly playerMaxHp: number;
  readonly isWeakReview: boolean;
  readonly weakReviewRemaining: number | null;
  readonly weakReviewTotal: number | null;
  readonly weakReviewCompleted: boolean;
  readonly weakItemCount: number;
  readonly judgePhraseIndex: number | null;
  readonly backingSwitchPending: boolean;
  readonly lastDefensePhraseLoopLogsCount: number | null;
  readonly recordCounts: {
    readonly recordDefensePhraseLoopLogs: number;
    readonly defenseStageClearUpsert: number;
    readonly onClear: number;
    readonly totalClearRecords: number;
  };
}

interface QaWindowApi {
  readonly forceClear: () => void;
  readonly forceGameOver: () => void;
  readonly seedWeakPhraseLoops: () => void;
  readonly completeCurrentPhrase: () => boolean;
  readonly pressNote: (midiNote: number) => boolean;
  readonly completeWeakReview: () => void;
  readonly simulateEnemyHit: () => void;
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

/** 伴奏切替（per_phrase の次ループ境界）が確定するまで待つ */
const waitForBackingSwitchSettled = async (page: Page): Promise<QaState> => {
  await page.waitForFunction(
    () => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      return Boolean(api && !api.getState().backingSwitchPending);
    },
    undefined,
    { timeout: 15_000 },
  );
  return readQaState(page);
};

const pressNote = async (page: Page, midiNote: number): Promise<QaState> => (
  page.evaluate((note) => {
    const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
    if (!api) {
      throw new Error('window.__QA__ is not defined');
    }
    api.pressNote(note);
    return api.getState();
  }, midiNote)
);

const MIDI_MI = 64;
const MIDI_RE = 62;
const MIDI_FA = 65;

const setupDefenseQaRoutes = async (page: Page): Promise<{ loopLogsPosts: number; lastPhraseLogsCount: number | null }> => {
  await page.addInitScript(() => {
    (window as Window & { __QA_ALLOW_LOOPBACK_ROUTES__?: boolean }).__QA_ALLOW_LOOPBACK_ROUTES__ = true;
  });

  const tracker: { loopLogsPosts: number; lastPhraseLogsCount: number | null } = {
    loopLogsPosts: 0,
    lastPhraseLogsCount: null,
  };

  const wavBuffer = buildSilenceWavBuffer(2.0);

  await page.route('**/__qa-audio/**', async (route) => {
    await route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Access-Control-Allow-Origin': '*',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
      body: wavBuffer,
    });
  });

  await page.route('**/rest/v1/**', async (route) => {
    const request = route.request();
    const url = request.url();

    if (url.includes('/rest/v1/rpc/rpc_record_defense_phrase_loop_logs')) {
      tracker.loopLogsPosts += 1;
      const bodyText = request.postData();
      if (bodyText) {
        try {
          const parsed = JSON.parse(bodyText) as { p_phrase_logs?: unknown };
          if (Array.isArray(parsed.p_phrase_logs)) {
            tracker.lastPhraseLogsCount = parsed.p_phrase_logs.length;
          }
        } catch {
          // ignore malformed body in mock
        }
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify('00000000-0000-4000-8000-00000000e999'),
      });
      return;
    }

    if (url.includes('/rest/v1/defense_stage_clears')) {
      await route.fulfill({
        status: request.method() === 'POST' ? 201 : 200,
        contentType: 'application/json',
        body: JSON.stringify(request.method() === 'POST' ? [] : null),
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

test.describe('PR5 Defense weak phrases & in-place weak review', () => {
  test('clear result shows weak phrases sorted, persists loop logs once, and runs weak review without HP damage', async ({ page }) => {
    const tracker = await setupDefenseQaRoutes(page);
    await page.goto('/__qa/defense-weak');

    const initial = await waitForPhase(page, 'playing');
    expect(initial.mountCount).toBe(1);

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.seedWeakPhraseLoops();
      api?.forceClear();
    });

    await waitForPhase(page, 'result');
    await expect(page.getByText('クリア！')).toBeVisible();
    const list = page.getByTestId('defense-weak-list');
    await expect(list).toBeVisible();
    await expect(list.getByText('苦手なフレーズ（3周以上）')).toBeVisible();
    await expect(list.getByText('QA Phrase 3')).toBeVisible();
    await expect(list.getByText('5周')).toBeVisible();
    await expect(list.getByText('QA Phrase 2')).toBeVisible();
    await expect(list.getByText('QA Phrase 4')).toBeVisible();
    await expect(list.getByText('QA Phrase 1')).toHaveCount(0);

    const listTexts = await list.locator('li').allInnerTexts();
    expect(listTexts[0]).toContain('QA Phrase 3');
    expect(listTexts[1]).toContain('QA Phrase 2');
    expect(listTexts[2]).toContain('QA Phrase 4');

    const afterClear = await readQaState(page);
    expect(afterClear.weakItemCount).toBe(3);
    expect(tracker.loopLogsPosts).toBe(1);
    expect(tracker.lastPhraseLogsCount).toBe(4);
    const clearCountAfterMain = afterClear.recordCounts.totalClearRecords;

    await page.getByRole('button', { name: '苦手なフレーズだけ再プレイ（3件）' }).click();
    const reviewPlaying = await waitForPhase(page, 'playing');
    expect(reviewPlaying.isWeakReview).toBe(true);
    expect(reviewPlaying.weakReviewTotal).toBe(3);
    expect(reviewPlaying.weakReviewRemaining).toBe(3);
    expect(reviewPlaying.mountId).toBe(initial.mountId);
    expect(reviewPlaying.mountCount).toBe(1);
    expect(reviewPlaying.audioFetchCount).toBe(initial.audioFetchCount);
    expect(reviewPlaying.audioDecodeCount).toBe(initial.audioDecodeCount);

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.simulateEnemyHit();
    });
    const afterHit = await readQaState(page);
    expect(afterHit.playerHp).toBe(afterHit.playerMaxHp);
    expect(afterHit.phase).toBe('playing');

    for (let step = 0; step < 3; step += 1) {
      const expectedRemaining = 3 - step;
      // 伴奏切替の確定前は復習位置を進めない仕様（iOS と同じ）。切替確定を待ってから次を弾く
      const stateBefore = await waitForBackingSwitchSettled(page);
      expect(stateBefore.weakReviewRemaining).toBe(expectedRemaining);
      const ok = await page.evaluate(() => {
        const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
        return api?.completeCurrentPhrase() ?? false;
      });
      expect(ok).toBe(true);
    }

    const completeOverlay = page.getByTestId('weak-review-complete-overlay');
    await expect(completeOverlay).toBeVisible();
    await expect(completeOverlay.getByText('復習完了！')).toBeVisible();
    await expect(completeOverlay.getByRole('button')).toHaveCount(2);
    await expect(completeOverlay.getByRole('button', { name: 'もう一度' })).toBeVisible();
    await expect(completeOverlay.getByRole('button', { name: '復習終了' })).toBeVisible();

    const afterFirstReview = await readQaState(page);
    expect(afterFirstReview.weakReviewCompleted).toBe(true);
    expect(afterFirstReview.recordCounts.totalClearRecords).toBe(clearCountAfterMain);
    expect(tracker.loopLogsPosts).toBe(1);

    await completeOverlay.getByRole('button', { name: 'もう一度' }).click();
    const reviewRetry = await waitForPhase(page, 'playing');
    expect(reviewRetry.runGeneration).toBe(reviewPlaying.runGeneration + 1);
    expect(reviewRetry.audioFetchCount).toBe(initial.audioFetchCount);
    expect(reviewRetry.audioDecodeCount).toBe(initial.audioDecodeCount);

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.completeWeakReview();
    });
    await expect(completeOverlay).toBeVisible();
    expect(tracker.loopLogsPosts).toBe(1);

    await completeOverlay.getByRole('button', { name: '復習終了' }).click();
    await expect(page.getByTestId('qa-harness-home')).toHaveText('qa.harnessHome screen=home');
  });

  test('fast 120ms input during weak review cannot complete before the last phrase (ファ) is played', async ({ page }) => {
    await setupDefenseQaRoutes(page);
    await page.goto('/__qa/defense-weak');
    await waitForPhase(page, 'playing');
    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.seedWeakPhraseLoops();
      api?.forceClear();
    });
    await waitForPhase(page, 'result');
    await page.getByRole('button', { name: '苦手なフレーズだけ再プレイ（3件）' }).click();
    const reviewPlaying = await waitForPhase(page, 'playing');
    expect(reviewPlaying.weakReviewTotal).toBe(3);

    // 復習キューは QA Phrase 3（ミ）→ 2（レ）→ 4（ファ）
    const ready = await waitForBackingSwitchSettled(page);
    expect(ready.judgePhraseIndex).toBe(2);
    expect(ready.weakReviewRemaining).toBe(3);

    // ミ→レ→レ→ファを 120ms 間隔で入力
    const afterMi = await pressNote(page, MIDI_MI);
    expect(afterMi.weakReviewRemaining).toBe(2);
    expect(afterMi.weakReviewCompleted).toBe(false);
    await page.waitForTimeout(120);
    const afterRe1 = await pressNote(page, MIDI_RE);
    await page.waitForTimeout(120);
    const afterRe2 = await pressNote(page, MIDI_RE);
    // 2 回目のレの直後でも完了しない（伴奏切替前に位置を進めない）
    expect(afterRe2.weakReviewCompleted).toBe(false);
    expect(afterRe2.weakReviewRemaining).toBeGreaterThanOrEqual(1);
    expect([1, 2]).toContain(afterRe2.weakReviewRemaining);
    expect(afterRe1.weakReviewCompleted).toBe(false);
    await page.waitForTimeout(120);
    const afterFa = await pressNote(page, MIDI_FA);
    // ファの伴奏へ切り替わる前なので、ファを弾いてもまだ完了しない
    expect(afterFa.weakReviewCompleted).toBe(false);
    expect(afterFa.weakReviewRemaining).toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId('weak-review-complete-overlay')).toHaveCount(0);

    // レの伴奏が確定した後にレを弾くと残り 1（判定はファへ）
    let state = await waitForBackingSwitchSettled(page);
    if (state.weakReviewRemaining === 2) {
      expect(state.judgePhraseIndex).toBe(1);
      state = await pressNote(page, MIDI_RE);
    }
    expect(state.weakReviewRemaining).toBe(1);
    expect(state.weakReviewCompleted).toBe(false);
    expect(state.judgePhraseIndex).toBe(3);

    // ファの伴奏が確定してからファを弾いて初めて完了
    const beforeFa = await waitForBackingSwitchSettled(page);
    expect(beforeFa.weakReviewCompleted).toBe(false);
    const done = await pressNote(page, MIDI_FA);
    expect(done.weakReviewCompleted).toBe(true);
    expect(done.weakReviewRemaining).toBe(0);
    await expect(page.getByTestId('weak-review-complete-overlay')).toBeVisible();
  });

  test('gameover result shows weak phrases and persists loop logs once', async ({ page }) => {
    const tracker = await setupDefenseQaRoutes(page);
    await page.goto('/__qa/defense-weak');

    await waitForPhase(page, 'playing');
    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.seedWeakPhraseLoops();
      api?.forceGameOver();
    });

    await waitForPhase(page, 'result');
    await expect(page.getByText('ゲームオーバー')).toBeVisible();
    await expect(page.getByTestId('defense-weak-list')).toBeVisible();
    await expect(page.getByRole('button', { name: '苦手なフレーズだけ再プレイ（3件）' })).toBeVisible();
    expect(tracker.loopLogsPosts).toBe(1);
    expect(tracker.lastPhraseLogsCount).toBe(4);
  });
});
