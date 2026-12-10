import { expect, test, type Page, type TestInfo } from '@playwright/test';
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
  readonly speedRatio: number;
  readonly preparedRatio: number;
  readonly score: number;
  readonly elapsedSec: number;
  readonly recordCounts: {
    readonly recordDefenseClearV2: number;
    readonly recordDefenseStageClearV2: number;
    readonly defenseStageClearUpsert: number;
    readonly onClear: number;
    readonly finalizeDefenseEndless: number;
    readonly upsertTrainingScore: number;
    readonly totalClearRecords: number;
  };
}

interface QaWindowApi {
  readonly forceClear: () => void;
  readonly forceGameOver: () => void;
  readonly forceEndlessPrompt: () => void;
  readonly answerCurrentQuestion: () => boolean;
  readonly getState: () => QaState;
}

interface NetworkRecordCounts {
  recordDefenseClearV2: number;
  recordDefenseStageClearV2: number;
  defenseStageClearUpsert: number;
  finalizeDefenseEndless: number;
  upsertTrainingScore: number;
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

const saveScreenshot = async (page: Page, testInfo: TestInfo, name: string): Promise<void> => {
  const path = testInfo.outputPath(name);
  await page.screenshot({ path, fullPage: true });
  await testInfo.attach(name, { path, contentType: 'image/png' });
};

const setupQaRoutes = async (page: Page): Promise<NetworkRecordCounts> => {
  await page.addInitScript(() => {
    (window as Window & { __QA_ALLOW_LOOPBACK_ROUTES__?: boolean }).__QA_ALLOW_LOOPBACK_ROUTES__ = true;
  });

  const networkCounts: NetworkRecordCounts = {
    recordDefenseClearV2: 0,
    recordDefenseStageClearV2: 0,
    defenseStageClearUpsert: 0,
    finalizeDefenseEndless: 0,
    upsertTrainingScore: 0,
  };

  const simpleWav = buildSilenceWavBuffer(1.0);
  const sharedProgressionWav = buildSilenceWavBuffer(4.0);
  const trainingWav = buildSilenceWavBuffer(1.0);

  await page.route('**/__qa-audio/**', async (route) => {
    const url = route.request().url();
    const body = url.includes('shared-progression')
      ? sharedProgressionWav
      : url.includes('training')
        ? trainingWav
        : simpleWav;
    await route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Access-Control-Allow-Origin': '*',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
      body,
    });
  });

  await page.route('**/rest/v1/**', async (route) => {
    const request = route.request();
    const url = request.url();
    const method = request.method().toUpperCase();

    if (url.includes('/rest/v1/rpc/rpc_record_defense_clear_v2')) {
      networkCounts.recordDefenseClearV2 += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          is_first_clear: networkCounts.recordDefenseClearV2 === 1,
          record_id: `qa-clear-rec-${networkCounts.recordDefenseClearV2}`,
          node_id: 'qa-node-1',
        }),
      });
      return;
    }

    if (url.includes('/rest/v1/rpc/rpc_record_defense_stage_clear_v2')) {
      networkCounts.recordDefenseStageClearV2 += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          is_first_clear: networkCounts.recordDefenseStageClearV2 === 1,
          record_id: `qa-stage-rec-${networkCounts.recordDefenseStageClearV2}`,
          stage_id: 'qa-stage-simple-1',
        }),
      });
      return;
    }

    if (url.includes('/rest/v1/rpc/rpc_finalize_defense_endless_record')) {
      networkCounts.finalizeDefenseEndless += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          record_id: 'qa-clear-rec-1',
          node_id: 'qa-node-1',
          stage_id: 'qa-stage-simple-1',
          improved_endless_best: true,
          enemies_defeated: 5,
        }),
      });
      return;
    }

    if (url.includes('/rest/v1/rpc/rpc_upsert_training_score')) {
      networkCounts.upsertTrainingScore += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            best_score: 5,
            best_rank: 'A',
            is_new_best: networkCounts.upsertTrainingScore === 1,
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

    if (url.includes('/rest/v1/defense_stage_clears')) {
      if (method === 'POST') {
        networkCounts.defenseStageClearUpsert += 1;
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(null),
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

  await page.route('**/functions/v1/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({}),
    });
  });

  return networkCounts;
};

test.describe('PR1 in-place replay QA', () => {
  test('1a. Defense normal clear -> retry in place -> second clear', async ({ page }, testInfo) => {
    const networkCounts = await setupQaRoutes(page);
    await page.goto('/__qa/defense-simple');

    const initial = await waitForPhase(page, 'playing');
    expect(initial.mountId).toBeTruthy();
    expect(initial.mountCount).toBe(1);
    expect(initial.audioLoadCount).toBeGreaterThan(0);
    expect(initial.audioContextState).toBe('running');
    expect(initial.isPlaying).toBe(true);
    expect(initial.isPaused).toBe(false);

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.forceClear();
    });

    await expect(page.getByText('クリア！')).toBeVisible();
    const retryBtn = page.getByRole('button', { name: 'もう一度' });
    await expect(retryBtn).toBeVisible();
    await expect(page.getByText('記録を保存しました')).toBeVisible();
    await saveScreenshot(page, testInfo, '1a-defense-clear-1.png');

    const afterFirstClear = await readQaState(page);
    expect(afterFirstClear.recordCounts.onClear).toBe(1);
    expect(afterFirstClear.recordCounts.defenseStageClearUpsert).toBe(1);
    expect(networkCounts.defenseStageClearUpsert).toBe(1);

    await retryBtn.click();
    const afterRetry = await waitForPhase(page, 'playing');
    expect(afterRetry.mountId).toBe(initial.mountId);
    expect(afterRetry.mountCount).toBe(1);
    expect(afterRetry.audioLoadCount).toBe(initial.audioLoadCount);
    expect(afterRetry.audioContextState).toBe('running');
    expect(afterRetry.runGeneration).toBe(initial.runGeneration + 1);

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.forceClear();
    });

    await expect(page.getByText('クリア！')).toBeVisible();
    await expect(page.getByText('記録を保存しました')).toBeVisible();
    await saveScreenshot(page, testInfo, '1a-defense-clear-2.png');

    const afterSecondClear = await readQaState(page);
    expect(afterSecondClear.recordCounts.onClear).toBe(2);
    expect(afterSecondClear.recordCounts.defenseStageClearUpsert).toBe(2);
    expect(networkCounts.defenseStageClearUpsert).toBe(2);
  });

  test('1b. Defense endless prompt No -> retry in place -> second clear', async ({ page }, testInfo) => {
    const networkCounts = await setupQaRoutes(page);
    await page.goto('/__qa/defense-tier');

    const initial = await waitForPhase(page, 'playing');
    expect(initial.mountId).toBeTruthy();
    expect(initial.mountCount).toBe(1);
    expect(initial.audioLoadCount).toBeGreaterThan(0);
    expect(initial.audioContextState).toBe('running');
    expect(initial.isPlaying).toBe(true);
    expect(initial.isPaused).toBe(false);

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.forceEndlessPrompt();
    });

    await expect(page.getByText('まだ続けますか？（エンドレスモード突入）')).toBeVisible();
    await saveScreenshot(page, testInfo, '1b-defense-endless-prompt.png');

    await page.getByRole('button', { name: 'いいえ' }).click();
    await expect(page.getByText('クリア！')).toBeVisible();
    const retryBtn = page.getByRole('button', { name: 'もう一度' });
    await expect(retryBtn).toBeVisible();
    await saveScreenshot(page, testInfo, '1b-defense-endless-no-result.png');

    const afterFirstClear = await readQaState(page);
    expect(afterFirstClear.recordCounts.recordDefenseClearV2).toBe(1);
    expect(afterFirstClear.recordCounts.onClear).toBe(1);
    expect(networkCounts.recordDefenseClearV2).toBe(1);

    await retryBtn.click();
    const afterRetry = await waitForPhase(page, 'playing');
    expect(afterRetry.mountId).toBe(initial.mountId);
    expect(afterRetry.mountCount).toBe(1);
    expect(afterRetry.audioLoadCount).toBe(initial.audioLoadCount);
    expect(afterRetry.audioContextState).toBe('running');
    expect(afterRetry.runGeneration).toBe(initial.runGeneration + 1);

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.forceEndlessPrompt();
    });

    await expect(page.getByText('まだ続けますか？（エンドレスモード突入）')).toBeVisible();
    await page.getByRole('button', { name: 'いいえ' }).click();
    await expect(page.getByText('クリア！')).toBeVisible();

    const afterSecondClear = await readQaState(page);
    expect(afterSecondClear.recordCounts.recordDefenseClearV2).toBe(2);
    expect(afterSecondClear.recordCounts.onClear).toBe(2);
    expect(networkCounts.recordDefenseClearV2).toBe(2);
  });

  test('2. Defense game over -> retry in place', async ({ page }, testInfo) => {
    const networkCounts = await setupQaRoutes(page);
    await page.goto('/__qa/defense-simple');

    const initial = await waitForPhase(page, 'playing');
    expect(initial.mountId).toBeTruthy();
    expect(initial.mountCount).toBe(1);
    expect(initial.audioLoadCount).toBeGreaterThan(0);

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.forceGameOver();
    });

    await expect(page.getByText('ゲームオーバー')).toBeVisible();
    const retryBtn = page.getByRole('button', { name: 'もう一度' });
    await expect(retryBtn).toBeVisible();
    await saveScreenshot(page, testInfo, '2-defense-gameover.png');

    const afterGameOver = await readQaState(page);
    expect(afterGameOver.recordCounts.totalClearRecords).toBe(0);
    expect(networkCounts.defenseStageClearUpsert).toBe(0);

    await retryBtn.click();
    const afterRetry = await waitForPhase(page, 'playing');
    expect(afterRetry.mountId).toBe(initial.mountId);
    expect(afterRetry.mountCount).toBe(1);
    expect(afterRetry.audioLoadCount).toBe(initial.audioLoadCount);
    expect(afterRetry.audioContextState).toBe('running');
    expect(afterRetry.runGeneration).toBe(initial.runGeneration + 1);
    await saveScreenshot(page, testInfo, '2-defense-gameover-after-retry.png');
  });

  test('3. shared_progression: 80% in practice -> switch to performance resets speedRatio & preparedRatio to 1.0 without remount', async ({ page }, testInfo) => {
    await setupQaRoutes(page);
    await page.goto('/__qa/defense-shared-progression');

    const initial = await waitForPhase(page, 'playing');
    expect(initial.practiceMode).toBe(true);
    expect(initial.speedRatio).toBe(1);
    expect(initial.preparedRatio).toBe(1);
    expect(initial.audioContextState).toBe('running');
    expect(initial.isPlaying).toBe(true);
    expect(initial.isPaused).toBe(false);

    const speedDownBtn = page.getByRole('button', { name: '速度を下げる' });
    await speedDownBtn.click();
    await speedDownBtn.click();
    await expect(page.getByText('80%')).toBeVisible();

    await page.waitForFunction(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      if (!api) return false;
      const state = api.getState();
      return Math.abs(state.speedRatio - 0.8) < 0.001 && Math.abs(state.preparedRatio - 0.8) < 0.001;
    }, undefined, { timeout: 15_000 });
    await saveScreenshot(page, testInfo, '3-shared-progression-practice-80.png');

    await page.getByRole('button', { name: '設定' }).click();
    const whileSettingsOpen = await readQaState(page);
    expect(whileSettingsOpen.isPaused).toBe(true);
    expect(whileSettingsOpen.isPlaying).toBe(false);
    await page.getByRole('radio', { name: '本番' }).check();
    await page.getByRole('button', { name: '最初から挑戦' }).click();

    const afterSwitch = await waitForPhase(page, 'playing');
    expect(afterSwitch.mountId).toBe(initial.mountId);
    expect(afterSwitch.mountCount).toBe(1);
    expect(afterSwitch.practiceMode).toBe(false);
    expect(afterSwitch.speedRatio).toBe(1);
    expect(afterSwitch.preparedRatio).toBe(1);
    expect(afterSwitch.audioContextState).toBe('running');
    expect(afterSwitch.isPlaying).toBe(true);
    expect(afterSwitch.isPaused).toBe(false);
    expect(afterSwitch.runGeneration).toBe(initial.runGeneration + 1);
    await saveScreenshot(page, testInfo, '3-shared-progression-performance-100.png');
  });

  test('4. Training: accumulate score -> change notation instrument keeps score & elapsedSec -> save image / retry / ranking / exit', async ({ page }, testInfo) => {
    const networkCounts = await setupQaRoutes(page);
    await page.goto('/__qa/training-basic');

    const initial = await waitForPhase(page, 'playing');
    expect(initial.mountId).toBeTruthy();
    expect(initial.mountCount).toBe(1);
    expect(initial.audioLoadCount).toBeGreaterThan(0);
    expect(initial.audioContextState).toBe('running');
    expect(initial.isPlaying).toBe(true);

    await page.waitForFunction(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      return Boolean(api && api.getState().elapsedSec > 0.15);
    }, undefined, { timeout: 10_000 });

    const answered = await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      if (!api) return false;
      const first = api.answerCurrentQuestion();
      const second = api.answerCurrentQuestion();
      return first && second;
    });
    expect(answered).toBe(true);

    const beforeSettings = await readQaState(page);
    expect(beforeSettings.score).toBeGreaterThanOrEqual(2);
    expect(beforeSettings.elapsedSec).toBeGreaterThan(0);

    await page.getByRole('button', { name: '設定' }).click();
    await page.locator('#notation-instrument-select').selectOption('trumpet_bb');
    await page.getByRole('button', { name: '閉じる' }).click();

    const afterSettings = await readQaState(page);
    expect(afterSettings.mountId).toBe(initial.mountId);
    expect(afterSettings.mountCount).toBe(1);
    expect(afterSettings.score).toBe(beforeSettings.score);
    expect(afterSettings.elapsedSec).toBeGreaterThanOrEqual(beforeSettings.elapsedSec);
    expect(afterSettings.elapsedSec).toBeGreaterThan(0);
    await saveScreenshot(page, testInfo, '4-training-after-instrument-change.png');

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.forceClear();
    });

    await expect(page.getByText('Training Result')).toBeVisible();
    await expect(page.getByText('スコアを保存しました')).toBeVisible();
    const retryBtn = page.getByRole('button', { name: /再挑戦|もう一度/ });
    await expect(retryBtn).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: '画像保存' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^jazzify-training-.*\.png$/);
    await saveScreenshot(page, testInfo, '4-training-result-1.png');

    const afterFirstFinish = await readQaState(page);
    expect(afterFirstFinish.recordCounts.upsertTrainingScore).toBe(1);
    expect(networkCounts.upsertTrainingScore).toBe(1);

    await retryBtn.click();
    const afterRetry = await waitForPhase(page, 'playing');
    expect(afterRetry.mountId).toBe(initial.mountId);
    expect(afterRetry.mountCount).toBe(1);
    expect(afterRetry.audioLoadCount).toBe(initial.audioLoadCount);
    expect(afterRetry.audioContextState).toBe('running');
    expect(afterRetry.isPlaying).toBe(true);
    expect(afterRetry.score).toBe(0);
    expect(afterRetry.runGeneration).toBe(initial.runGeneration + 1);

    const secondRunAnswered = await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      if (!api) return false;
      const first = api.answerCurrentQuestion();
      const second = api.answerCurrentQuestion();
      return first && second;
    });
    expect(secondRunAnswered).toBe(true);
    const beforeSecondFinish = await readQaState(page);
    expect(beforeSecondFinish.score).toBe(beforeSettings.score);

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.forceClear();
    });

    await expect(page.getByText('Training Result')).toBeVisible();
    await expect(page.getByText('スコアを保存しました')).toBeVisible();
    await saveScreenshot(page, testInfo, '4-training-result-2.png');

    const afterSecondFinish = await readQaState(page);
    expect(afterSecondFinish.recordCounts.upsertTrainingScore).toBe(2);
    expect(networkCounts.upsertTrainingScore).toBe(2);

    await page.getByRole('button', { name: 'ランキングを見る' }).click();
    await expect(page.getByTestId('qa-harness-home')).toHaveText('qa.harnessHome screen=ranking');
    await saveScreenshot(page, testInfo, '4-training-after-ranking.png');

    await page.getByTestId('qa-relaunch-training').click();
    const relaunched = await waitForPhase(page, 'playing');
    expect(relaunched.audioContextState).toBe('running');

    await page.evaluate(() => {
      const api = (window as Window & { __QA__?: QaWindowApi }).__QA__;
      api?.forceClear();
    });
    await expect(page.getByText('Training Result')).toBeVisible();
    await expect(page.getByText('スコアを保存しました')).toBeVisible();

    const afterThirdFinish = await readQaState(page);
    expect(afterThirdFinish.recordCounts.upsertTrainingScore).toBe(3);
    expect(networkCounts.upsertTrainingScore).toBe(3);

    // HUD にも「終了」があるため、結果オーバーレイ内に限定し、オーバーレイが HUD を覆っていることも確認する
    const resultOverlay = page.locator('div.fixed.inset-0.z-50', { hasText: 'Training Result' }).last();
    await expect(resultOverlay).toBeVisible();
    const hudExit = page.getByRole('button', { name: '終了' }).first();
    const hudBox = await hudExit.boundingBox();
    if (hudBox) {
      const coveredByOverlay = await page.evaluate(({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return el ? el.closest('div.fixed.inset-0.z-50') !== null : false;
      }, { x: hudBox.x + hudBox.width / 2, y: hudBox.y + hudBox.height / 2 });
      expect(coveredByOverlay).toBe(true);
    }
    await resultOverlay.getByRole('button', { name: '終了' }).click();
    await expect(page.getByTestId('qa-harness-home')).toHaveText('qa.harnessHome screen=home');
    await saveScreenshot(page, testInfo, '4-training-after-exit.png');
  });
});
